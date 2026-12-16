"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { getDatabase } from "@/lib/db";

export async function setRecapHidden(invoice: boolean, id: number, hide: boolean) {
  const admin = await requireRole("admin");
  if (typeof invoice !== "boolean" || typeof hide !== "boolean" || !Number.isSafeInteger(id) || id < 1) {
    throw new Error("Transaksi tidak valid.");
  }
  const db = await getDatabase();
  const sql = invoice
    ? "UPDATE invoices SET recap_hidden_by = ? WHERE order_id = ?"
    : "UPDATE payment_transactions SET recap_hidden_by = ? WHERE id = ?";
  await db.run(sql, hide ? admin.id : null, id);
  revalidatePath("/rekap");
}
