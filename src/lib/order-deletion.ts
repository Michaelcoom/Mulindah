import "server-only";

import { getDatabase } from "@/lib/db";
import { OrderInputError, readOrder } from "@/lib/orders";

export function deletionVersion({ order, jobs }: NonNullable<Awaited<ReturnType<typeof readOrder>>>) {
  return JSON.stringify([order.updatedAt, order.invoiceId, jobs.map((job) => [job.id, job.updatedAt])]);
}

export async function deleteOrderRecords(orderId: number, version: string, adminId: number) {
  const db = await getDatabase();
  await db.transaction(async (tx) => {
    const current = await readOrder(orderId, tx);
    if (!current) throw new OrderInputError("Pesanan tidak ditemukan.");
    if (deletionVersion(current) !== version) {
      throw new OrderInputError("Pesanan sudah berubah. Muat ulang dan periksa kembali sebelum menghapus.");
    }

    // Save storage locations before removing the records. Delete files only after commit.
    const statements = [
      `INSERT INTO pending_order_files (order_id, job_id, storage_name, original_name)
       SELECT j.order_id, j.id, f.storage_name, f.original_name FROM job_files f
       JOIN jobs j ON j.id = f.job_id WHERE j.order_id = ? AND f.deleted_at IS NULL`,
      "DELETE FROM payment_transactions WHERE invoice_id IN (SELECT id FROM invoices WHERE order_id = ?)",
      "DELETE FROM invoice_items WHERE order_id = ?",
      "DELETE FROM invoices WHERE order_id = ?",
      "DELETE FROM history WHERE order_id = ?",
      "DELETE FROM job_files WHERE job_id IN (SELECT id FROM jobs WHERE order_id = ?)",
      "DELETE FROM jobs WHERE order_id = ?",
      "DELETE FROM orders WHERE id = ?",
    ];
    await tx.batch([
      {
        sql: `INSERT INTO deleted_orders (order_id, deleted_by, deleted_at, last_history_id)
          SELECT ?, ?, ?, COALESCE(MAX(id), 0) FROM history WHERE order_id = ?`,
        args: [orderId, adminId, Date.now(), orderId],
      },
      ...statements.map((sql) => ({ sql, args: [orderId] })),
    ]);
  });
}
