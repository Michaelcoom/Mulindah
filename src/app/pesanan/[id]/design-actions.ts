"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { insertHistory } from "@/lib/history";
import { readProductionJob, uploadRestriction } from "@/lib/production";

type DesignState = { error: string | null };

export async function completeDesign(jobId: string, _state: DesignState, _form: FormData): Promise<DesignState> {
  const user = await requireRole("designer", "admin");
  const db = await getDatabase();
  const result = await db.transaction(async (db) => {
    const job = await readProductionJob(db, jobId);
    if (!job || !job.requiresDesign) return { error: "Surat kerja desain tidak ditemukan." };
    if (job.status === "cetak") return { orderId: job.orderId, error: null };
    const restriction = uploadRestriction(job);
    if (restriction) return { error: restriction };
    if (!await db.get(`SELECT 1 FROM job_files
      WHERE job_id = ? AND replaced_at IS NULL AND pickup_removed_at IS NULL AND sash_slot IS NULL`, jobId)) {
      return { error: "Unggah file desain sebelum mengirim SK ke antrean cetak." };
    }

    const now = Date.now();
    await db.batch([
      { sql: "UPDATE jobs SET production_status = 'cetak', updated_at = ? WHERE id = ?", args: [now, jobId] },
      { sql: "UPDATE orders SET updated_at = ? WHERE id = ?", args: [now, job.orderId] },
      insertHistory({ actorId: user.id, orderId: job.orderId, jobId, type: "production_status", from: "desain", to: "cetak", at: now }),
    ]);
    return { orderId: job.orderId, error: null };
  });

  if (result.error) return { error: result.error };
  revalidatePath(`/pesanan/${result.orderId}`);
  revalidatePath("/dashboard/[role]", "page");
  return { error: null };
}
