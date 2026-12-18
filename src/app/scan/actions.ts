"use server";

import { revalidatePath } from "next/cache";
import { requireRole, type SessionUser } from "@/lib/auth";
import { isInvoiceId, isJobId, isSettled, type PaymentStatus, type ProductionStatus } from "@/lib/order-values";
import { getDatabase } from "@/lib/db";
import { insertHistory } from "@/lib/history";
import { deletePickupFiles } from "@/lib/production-files";
import { syncFinishedStock } from "@/lib/stock-completion";
import { OrderInputError } from "@/lib/orders";

type ScanJob = { id: string; customerName: string; orderId: number };

export type ScanResult =
  | { status: "error"; title: string; message: string; id?: string }
  | ({ status: "payment"; title: string; message: string; mustPay: boolean } & ScanJob)
  | ({ status: "success"; title: string; message?: string } & ScanJob);

function rejection(message: string, id?: string): ScanResult {
  return { status: "error", title: "Scan gagal", message, id };
}

const retryDeletion = "Penghapusan file belum selesai. Pindai SK ini lagi untuk mencoba ulang.";

async function applyTransition(user: SessionUser, rawCode: string, overrideReason?: string): Promise<ScanResult> {
  const id = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
  const forPrint = user.role === "pickup";
  const byInvoice = isInvoiceId(id);
  if (forPrint && byInvoice) return rejection("Pindai QR surat kerja untuk menandai satu jenis selesai.", id);
  if (!byInvoice && !isJobId(id)) return rejection(forPrint ? "Masukkan SKid yang diawali SK-." : "Masukkan nomor nota atau SKid.");
  const db = await getDatabase();
  let jobIds: string[] = [];
  const result = await db.transaction(async (db): Promise<ScanResult | "picked-up"> => {
    const rows = await db.all<ScanJob & { status: ProductionStatus; paymentStatus: PaymentStatus | null }>(
      `SELECT j.id, j.order_id AS orderId, o.customer_name AS customerName, j.production_status AS status,
        i.effective_status AS paymentStatus FROM jobs j JOIN orders o ON o.id = j.order_id
       LEFT JOIN invoice_status i ON i.order_id = o.id
       WHERE ${byInvoice ? "i.id = ?" : "COALESCE(j.sheet_id, j.id) = ?"}`, id);
    if (!rows.length) return rejection(byInvoice ? "Nota tidak ditemukan atau sudah diganti." : "Surat kerja tidak ditemukan.", id);
    jobIds = rows.map((row) => row.id);
    if (rows.every((row) => row.status === "diambil")) return "picked-up";
    const active = rows.filter((row) => row.status !== "diambil" && (!forPrint || row.status !== "selesai"));
    const job = active[0];
    if (!job) return rejection("SK sudah selesai dicetak.", id);

    const context = { id, customerName: job.customerName, orderId: job.orderId };
    if (forPrint && active.some((item) => item.status === "kasir")) return rejection("Kasir belum membuat nota untuk SK ini.", id);
    if (forPrint && active.some((item) => item.status === "desain")) return rejection("SK masih dalam tahap desain.", id);
    if (!forPrint && active.some((item) => item.status !== "selesai")) {
      return rejection(byInvoice ? "Belum semua SK siap diambil. Pindai SK jika hanya mengambil sebagian." : "SK belum selesai dicetak.", id);
    }

    const paymentBlocked = !forPrint && !isSettled(job.paymentStatus);
    const mustPay = job.paymentStatus === "hutang";
    if (paymentBlocked && (!overrideReason || mustPay)) {
      const payment = mustPay ? "Nota masih berstatus Hutang." : job.paymentStatus === "dp" ? "Nota masih berstatus DP." :
        job.paymentStatus === null ? "Nota belum dibuat." : "Nota belum dibayar.";
      return { status: "payment", title: "Pembayaran belum lunas", message: `${payment} Catat pelunasan sebelum pengambilan.`, mustPay, ...context };
    }

    const next = forPrint ? "selesai" : "diambil";
    const now = Date.now();
    const ids = JSON.stringify(active.map((item) => item.id));
    if (!forPrint) await db.run(`UPDATE job_files SET pickup_removed_at = ? WHERE job_id IN (SELECT value FROM json_each(?))
      AND replaced_at IS NULL AND pickup_removed_at IS NULL`, now, ids);
    await db.batch([
      { sql: "UPDATE jobs SET production_status = ?, updated_at = ? WHERE id IN (SELECT value FROM json_each(?))", args: [next, now, ids] },
      { sql: "UPDATE orders SET updated_at = ? WHERE id = ?", args: [now, job.orderId] },
      ...active.map((item) => insertHistory({
        actorId: user.id, orderId: job.orderId, jobId: item.id, type: "production_status",
        from: item.status, to: next, reason: paymentBlocked ? overrideReason : undefined, at: now,
      })),
    ]);
    if (forPrint) await syncFinishedStock(db, user.id, now, active.map(({ id }) => ({ id, wasFinished: false })));
    return {
      status: "success", title: forPrint ? "Sudah bisa diambil" : "Pesanan sudah diambil",
      message: paymentBlocked ? "Pengambilan dicatat dengan alasan dari admin." : undefined, ...context,
    };
  }).catch((error: unknown) => {
    if (error instanceof OrderInputError) return rejection(error.message, id);
    throw error;
  });

  if (result === "picked-up") {
    const removed = forPrint || await deletePickupFiles(jobIds);
    return rejection(removed ? "Pesanan sudah diambil." : `Pesanan sudah diambil. ${retryDeletion}`, id);
  }

  if (result.status === "success") {
    if (forPrint) {
      revalidatePath("/stok");
      revalidatePath("/stok/riwayat");
    }
    revalidatePath("/dashboard/[role]", "page");
    revalidatePath(`/pesanan/${result.orderId}`);
    revalidatePath("/sk/[id]/cetak", "page");
    if (!forPrint && !await deletePickupFiles(jobIds)) {
      return { ...result, message: result.message ? `${result.message} ${retryDeletion}` : retryDeletion };
    }
  }
  return result;
}

export async function listReadyJobs(search: string, page: number) {
  await requireRole("pickup");
  const query = typeof search === "string" ? search.trim().slice(0, 120) : "";
  const size = 20;
  const offset = page > 0 && Number.isSafeInteger(page * size) ? (page - 1) * size : 0;
  const jobs = await (await getDatabase()).all<{
    id: string; customer: string; product: string; quantity: number; readyAt: number; total: number;
  }>(`SELECT j.id, o.customer_name AS customer, p.name AS product, j.quantity, j.updated_at AS readyAt, COUNT(*) OVER() AS total
    FROM work_sheets j JOIN orders o ON o.id = j.order_id JOIN product_types p ON p.id = j.product_type_id
    WHERE j.production_status = 'selesai' AND (? = '' OR instr(lower(o.customer_name), lower(?)) OR instr(lower(j.id), lower(?)))
    ORDER BY j.updated_at DESC, j.id LIMIT ? OFFSET ?`, query, query, query, size, offset);
  const total = jobs[0]?.total ?? 0;
  return { jobs, total, hasNext: offset + size < total };
}

export async function scanTicket(code: string): Promise<ScanResult> {
  const user = await requireRole("pickup", "kasir", "admin");
  return applyTransition(user, code);
}

export async function overridePickup(code: string, rawReason: string): Promise<ScanResult> {
  const user = await requireRole("admin");
  const reason = typeof rawReason === "string" ? rawReason.trim() : "";
  if (!reason || reason.length > 500) return rejection("Isi alasan pengambilan, maksimal 500 karakter.", code);
  return applyTransition(user, code, reason);
}
