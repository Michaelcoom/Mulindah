"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { insertHistory, recordHistory } from "@/lib/history";
import { ownsPhotoJob, PRINT_QUEUE_FILTER, readPrintBatch, recordOperatorReprint, type OperatorReprint } from "@/lib/production";

type PrintState = { error: string | null };

export async function startOperatorPrint(jobId: string, _state: PrintState, form: FormData): Promise<PrintState> {
  const user = await requireRole("cetak");
  const field = form.get("operator");
  const operator = typeof field === "string" ? field.trim() : "";
  if (!operator || operator.length > 80 || /[\u0000-\u001f\u007f]/.test(operator)) {
    return { error: "Isi nama operator yang valid, maksimal 80 karakter." };
  }

  const db = await getDatabase();
  const result = await db.transaction(async (db) => {
    const sheets = await db.all<{ id: string; orderId: number; printedBy: string | null; revision: number }>(
      `SELECT j.id, j.order_id AS orderId, j.printed_by AS printedBy, j.revision_number AS revision
       FROM work_sheets j WHERE j.order_id = (SELECT order_id FROM jobs WHERE id = ?)
         AND (j.id = ? OR ?) AND ${PRINT_QUEUE_FILTER} ORDER BY j.id`, jobId, jobId, Number(form.get("all") === "on"));
    if (!sheets.some((sheet) => sheet.id === jobId)) return null;
    const printBatch = crypto.randomUUID();
    const at = Date.now();
    await db.batch(sheets.map((job) => insertHistory({
      actorId: user.id, orderId: job.orderId, jobId: job.id, type: "print_sk", from: job.printedBy ?? undefined,
      to: operator, enteredName: operator, at, jobRevision: job.revision, printBatch,
    })));
    return db.value<number>("SELECT id FROM history WHERE print_batch = ? AND job_id = ?", printBatch, jobId);
  });

  if (!result) return { error: "SK ini sudah keluar dari antrean cetak." };
  redirect(`/sk/${jobId}/cetak?cetakan=${result}`);
}

export async function openOperatorPrint(jobId: string, printId: number): Promise<PrintState> {
  const user = await requireRole("cetak");
  if (typeof jobId !== "string" || !Number.isSafeInteger(printId) || printId < 1) return { error: "Cetakan tidak valid." };

  const started = await (await getDatabase()).transaction(async (db) => {
    const tickets = await readPrintBatch(db, user.id, jobId, printId);
    if (!tickets.length || tickets.some((ticket) => ticket.opened || !ticket.eligible)) return null;

    const now = Date.now();
    await db.batch(tickets.flatMap((ticket) => [
      { sql: "UPDATE history SET print_opened_at = ? WHERE id = ?", args: [now, ticket.id] },
      { sql: "UPDATE jobs SET printed_by = ?, printed_at = ?, updated_at = ? WHERE COALESCE(sheet_id, id) = ?", args: [ticket.operator, now, now, ticket.jobId] },
    ]));
    return tickets[0];
  });
  if (!started) return { error: "SK sudah berubah atau sudah diproses. Kembali ke antrean cetak." };
  revalidatePath("/dashboard/[role]", "page");
  revalidatePath(`/pesanan/${started.orderId}`);
  return { error: null };
}

export async function openOperatorReprint(jobId: string, preview: OperatorReprint): Promise<PrintState> {
  const user = await requireRole("cetak");
  if (typeof jobId !== "string" || !preview || !await recordOperatorReprint(user.id, jobId, preview)) {
    return { error: "SK sudah berubah atau sudah dicetak ulang. Buka kembali dari Sedang diproses." };
  }
  return { error: null };
}

export async function recordReceiptPrint(kind: "nota" | "sk", id: string, revision?: number) {
  const user = await requireRole("admin", "kasir", "photographer");
  if ((kind !== "nota" && kind !== "sk") || typeof id !== "string") return { error: "Dokumen tidak valid." };

  const db = await getDatabase();
  return db.transaction(async (db) => {
    if (user.role === "photographer" && (kind !== "sk" || revision !== undefined || !await ownsPhotoJob(db, id, user.id))) {
      return { error: "Dokumen tidak ditemukan." };
    }
    const sql = kind === "nota" ? "SELECT order_id FROM invoice_status WHERE id = ?" : "SELECT order_id FROM work_sheets WHERE id = ?";
    const orderId = await db.value(sql, id) as number | undefined;
    if (!orderId) return { error: "Dokumen tidak ditemukan." };
    if (kind === "nota" && revision !== undefined && await db.value("SELECT updated_at FROM invoice_status WHERE id = ?", id) !== revision) {
      return { error: "Nota sudah berubah. Muat ulang sebelum mencetak." };
    }
    if (kind === "sk" && revision !== undefined) {
      const sheets = await db.values<string>(`SELECT j.id FROM work_sheets j JOIN orders o ON o.id = j.order_id
        WHERE o.id = ? AND o.updated_at = ?`, orderId, revision);
      if (!sheets.length) return { error: "Pesanan sudah berubah. Muat ulang sebelum mencetak." };
      await db.batch(sheets.map((jobId) => insertHistory({ actorId: user.id, orderId, jobId, type: "print_sk", at: Date.now() })));
      return { error: null };
    }

    await recordHistory(db, {
      actorId: user.id, orderId, jobId: kind === "sk" ? id : undefined,
      type: kind === "sk" ? "print_sk" : "print_nota", at: Date.now(),
    });
    return { error: null };
  });
}
