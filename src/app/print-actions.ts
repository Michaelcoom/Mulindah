"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { recordHistory } from "@/lib/history";
import { readProductionJob } from "@/lib/production";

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
    const job = await readProductionJob(db, jobId);
    if (!job || job.status !== "cetak") return null;
    const now = Date.now();
    await db.run("UPDATE jobs SET printed_by = ?, printed_at = ?, updated_at = ? WHERE id = ?", operator, now, now, jobId);
    const history = await recordHistory(db, {
      actorId: user.id, orderId: job.orderId, jobId, type: "print_sk", from: job.printedBy ?? undefined,
      to: operator, enteredName: operator, at: now,
    });
    return { id: Number(history.lastInsertRowid), orderId: job.orderId };
  });

  if (!result) return { error: "SK ini sudah keluar dari antrean cetak." };
  revalidatePath("/dashboard/cetak");
  revalidatePath(`/pesanan/${result.orderId}`);
  revalidatePath(`/sk/${jobId}/cetak`);
  redirect(`/sk/${jobId}/cetak?cetakan=${result.id}`);
}

export async function openOperatorPrint(jobId: string, printId: number): Promise<PrintState> {
  const user = await requireRole("cetak");
  if (typeof jobId !== "string" || !Number.isSafeInteger(printId) || printId < 1) return { error: "Cetakan tidak valid." };

  const started = await (await getDatabase()).run(`UPDATE history SET print_opened_at = ?
    WHERE id = ? AND job_id = ? AND actor_id = ? AND event_type = 'print_sk'
      AND entered_name IS NOT NULL AND print_opened_at IS NULL`, Date.now(), printId, jobId, user.id);
  return started.changes ? { error: null } : { error: "Cetakan ini sudah dibuka. Kembali ke antrean untuk mencetak lagi." };
}

export async function recordReceiptPrint(kind: "nota" | "sk", id: string) {
  const user = await requireRole("admin", "kasir");
  if ((kind !== "nota" && kind !== "sk") || typeof id !== "string") return { error: "Dokumen tidak valid." };

  const db = await getDatabase();
  return db.transaction(async (db) => {
    const sql = kind === "nota" ? "SELECT order_id FROM invoices WHERE id = ?" : "SELECT order_id FROM jobs WHERE id = ?";
    const orderId = await db.value(sql, id) as number | undefined;
    if (!orderId) return { error: "Dokumen tidak ditemukan." };

    await recordHistory(db, {
      actorId: user.id, orderId, jobId: kind === "sk" ? id : undefined,
      type: kind === "sk" ? "print_sk" : "print_nota", at: Date.now(),
    });
    return { error: null };
  });
}
