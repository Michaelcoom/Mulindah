"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { recordHistory } from "@/lib/history";
import { PRINT_QUEUE_FILTER } from "@/lib/production";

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
    const job = await db.get<{ orderId: number; printedBy: string | null; revision: number }>(
      `SELECT j.order_id AS orderId, j.printed_by AS printedBy, j.revision_number AS revision
       FROM jobs j WHERE j.id = ? AND ${PRINT_QUEUE_FILTER}`, jobId);
    if (!job) return null;
    const history = await recordHistory(db, {
      actorId: user.id, orderId: job.orderId, jobId, type: "print_sk", from: job.printedBy ?? undefined,
      to: operator, enteredName: operator, at: Date.now(), jobRevision: job.revision,
    });
    return Number(history.lastInsertRowid);
  });

  if (!result) return { error: "SK ini sudah keluar dari antrean cetak." };
  redirect(`/sk/${jobId}/cetak?cetakan=${result}`);
}

export async function openOperatorPrint(jobId: string, printId: number): Promise<PrintState> {
  const user = await requireRole("cetak");
  if (typeof jobId !== "string" || !Number.isSafeInteger(printId) || printId < 1) return { error: "Cetakan tidak valid." };

  const started = await (await getDatabase()).transaction(async (db) => {
    const ticket = await db.get<{ orderId: number; operator: string }>(`SELECT j.order_id AS orderId, h.entered_name AS operator
      FROM history h JOIN jobs j ON j.id = h.job_id AND j.order_id = h.order_id
      WHERE h.id = ? AND j.id = ? AND h.actor_id = ? AND h.event_type = 'print_sk'
        AND h.job_revision = j.revision_number AND h.entered_name IS NOT NULL AND h.print_opened_at IS NULL
        AND ${PRINT_QUEUE_FILTER}`, printId, jobId, user.id);
    if (!ticket) return null;

    const now = Date.now();
    await db.batch([
      { sql: "UPDATE history SET print_opened_at = ? WHERE id = ?", args: [now, printId] },
      { sql: "UPDATE jobs SET printed_by = ?, printed_at = ?, updated_at = ? WHERE id = ?", args: [ticket.operator, now, now, jobId] },
    ]);
    return ticket;
  });
  if (!started) return { error: "SK sudah berubah atau sudah diproses. Kembali ke antrean cetak." };
  revalidatePath("/dashboard/[role]", "page");
  revalidatePath(`/pesanan/${started.orderId}`);
  return { error: null };
}

export async function recordReceiptPrint(kind: "nota" | "sk", id: string) {
  const user = await requireRole("admin", "kasir");
  if ((kind !== "nota" && kind !== "sk") || typeof id !== "string") return { error: "Dokumen tidak valid." };

  const db = await getDatabase();
  return db.transaction(async (db) => {
    const sql = kind === "nota" ? "SELECT order_id FROM invoice_status WHERE id = ?" : "SELECT order_id FROM jobs WHERE id = ?";
    const orderId = await db.value(sql, id) as number | undefined;
    if (!orderId) return { error: "Dokumen tidak ditemukan." };

    await recordHistory(db, {
      actorId: user.id, orderId, jobId: kind === "sk" ? id : undefined,
      type: kind === "sk" ? "print_sk" : "print_nota", at: Date.now(),
    });
    return { error: null };
  });
}
