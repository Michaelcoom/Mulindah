"use server";

import { revalidatePath } from "next/cache";
import { requireRole, type SessionUser } from "@/lib/auth";
import { isSettled } from "@/lib/order-values";
import { getDatabase } from "@/lib/db";
import { insertHistory } from "@/lib/history";
import { readProductionJob } from "@/lib/production";
import { deletePickupFiles, queuePickupFileDeletion } from "@/lib/production-files";

type ScanJob = { id: string; customerName: string; orderId: number };

export type ScanResult =
  | { status: "error"; title: string; message: string; id?: string }
  | ({ status: "payment"; title: string; message: string } & ScanJob)
  | ({ status: "success"; title: string; message?: string } & ScanJob);

function rejection(message: string, id?: string): ScanResult {
  return { status: "error", title: "Scan gagal", message, id };
}

const retryDeletion = "Penghapusan file belum selesai. Pindai SK ini lagi untuk mencoba ulang.";

async function applyTransition(user: SessionUser, rawCode: string, overrideReason?: string): Promise<ScanResult> {
  const id = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
  if (!/^SK-[A-Z0-9-]{1,61}$/.test(id)) return rejection("Masukkan SKid yang diawali SK-.");

  const forPrint = user.role === "cetak";
  const db = await getDatabase();
  const result = await db.transaction(async (db): Promise<ScanResult | "picked-up"> => {
    const job = await readProductionJob(db, id);
    if (!job) return rejection("Surat kerja tidak ditemukan.", id);
    if (job.status === "diambil") return "picked-up";

    const context = { id, customerName: job.customerName, orderId: job.orderId };
    if (forPrint && job.status !== "cetak") {
      return rejection(job.status === "desain" ? "SK masih dalam tahap desain." : "SK sudah selesai dicetak.", id);
    }
    if (!forPrint && job.status !== "selesai") return rejection("SK belum selesai dicetak.", id);

    const paymentBlocked = !forPrint && !isSettled(job.paymentStatus);
    if (paymentBlocked && !overrideReason) {
      const payment = job.paymentStatus === "dp" ? "Nota masih berstatus DP." :
        job.paymentStatus === null ? "Nota belum dibuat." : "Nota belum dibayar.";
      return { status: "payment", title: "Pembayaran belum lunas", message: `${payment} Catat pelunasan sebelum pengambilan.`, ...context };
    }

    const next = forPrint ? "selesai" : "diambil";
    const now = Date.now();
    if (!forPrint) await queuePickupFileDeletion(db, id, now);
    await db.batch([
      { sql: "UPDATE jobs SET production_status = ?, updated_at = ? WHERE id = ?", args: [next, now, id] },
      { sql: "UPDATE orders SET updated_at = ? WHERE id = ?", args: [now, job.orderId] },
      insertHistory({
        actorId: user.id, orderId: job.orderId, jobId: id, type: "production_status",
        from: job.status, to: next, reason: paymentBlocked ? overrideReason : undefined, at: now,
      }),
    ]);
    return {
      status: "success", title: forPrint ? "Dah bisa diambil" : "Pesanan sudah diambil",
      message: paymentBlocked ? "Pengambilan dicatat dengan alasan dari admin." : undefined, ...context,
    };
  });

  if (result === "picked-up") {
    const removed = forPrint || await deletePickupFiles([id]);
    return rejection(removed ? "Pesanan sudah diambil." : `Pesanan sudah diambil. ${retryDeletion}`, id);
  }

  if (result.status === "success") {
    revalidatePath("/dashboard/[role]", "page");
    revalidatePath(`/pesanan/${result.orderId}`);
    revalidatePath(`/sk/${result.id}/cetak`);
    if (!forPrint && !await deletePickupFiles([id])) {
      return { ...result, message: result.message ? `${result.message} ${retryDeletion}` : retryDeletion };
    }
  }
  return result;
}

export async function scanTicket(code: string): Promise<ScanResult> {
  const user = await requireRole("cetak", "kasir", "admin");
  return applyTransition(user, code);
}

export async function overridePickup(code: string, rawReason: string): Promise<ScanResult> {
  const user = await requireRole("admin");
  const reason = typeof rawReason === "string" ? rawReason.trim() : "";
  if (!reason || reason.length > 500) return rejection("Isi alasan pengambilan, maksimal 500 karakter.", code);
  return applyTransition(user, code, reason);
}
