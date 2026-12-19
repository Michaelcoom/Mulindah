import "server-only";

import type { SessionUser } from "@/lib/auth";
import { PHOTO_KEY } from "@/lib/catalog";
import { getDatabase } from "@/lib/db";
import { insertHistory } from "@/lib/history";
import type { ProductionStatus } from "@/lib/order-values";
import { OrderInputError } from "@/lib/orders";
import { isFinished, syncFinishedStock } from "@/lib/stock-completion";

type SheetLine = {
  id: string; orderId: number; customerName: string; createdBy: number; catalogKey: string | null;
  status: ProductionStatus; updatedAt: number; orderUpdatedAt: number;
};

// The Foto button and Pick-Up scanner finish the same grouped SK in one transaction.
export async function finishSheet(user: SessionUser, sheetId: string, revision?: number) {
  return (await getDatabase()).transaction(async (db) => {
    const rows = await db.all<SheetLine>(`SELECT j.id, j.order_id AS orderId, o.customer_name AS customerName,
      o.created_by AS createdBy, p.catalog_key AS catalogKey, j.production_status AS status,
      j.updated_at AS updatedAt, o.updated_at AS orderUpdatedAt
      FROM jobs j JOIN orders o ON o.id = j.order_id JOIN product_types p ON p.id = j.product_type_id
      WHERE COALESCE(j.sheet_id, j.id) = ?`, sheetId);
    const photo = user.role === "photographer";
    if (!rows.length || (!photo && user.role !== "pickup") ||
        (photo && rows.some((row) => row.createdBy !== user.id || row.catalogKey !== PHOTO_KEY))) {
      throw new OrderInputError("Surat kerja tidak ditemukan.");
    }
    if (rows.every((row) => row.status === "diambil")) throw new OrderInputError("Pesanan sudah diambil.");
    const active = rows.filter((row) => !isFinished(row.status));
    if (!active.length) throw new OrderInputError("SK sudah selesai dicetak.");
    const latest = Math.max(...rows.map((row) => row.updatedAt));
    if (photo && (revision !== latest || active.some((row) => row.status !== "foto"))) {
      throw new OrderInputError("SK sudah berubah. Muat ulang halaman dan periksa kembali.");
    }
    if (active.some((row) => row.status === "kasir")) throw new OrderInputError("Kasir belum membuat nota untuk SK ini.");
    if (active.some((row) => row.status === "desain")) throw new OrderInputError("SK masih dalam tahap desain.");

    const { orderId, customerName, orderUpdatedAt } = active[0];
    const now = Math.max(Date.now(), orderUpdatedAt + 1, latest + 1);
    await db.batch([
      {
        sql: `UPDATE jobs SET production_status = 'selesai', updated_at = ?,
          printed_by = CASE WHEN production_status = 'foto' THEN COALESCE(printed_by,
            (SELECT username FROM users JOIN orders ON orders.created_by = users.id WHERE orders.id = jobs.order_id))
            ELSE printed_by END,
          printed_at = CASE WHEN production_status = 'foto' THEN COALESCE(printed_at, ?) ELSE printed_at END
          WHERE id IN (SELECT value FROM json_each(?))`,
        args: [now, now, JSON.stringify(active.map((row) => row.id))],
      },
      { sql: "UPDATE orders SET updated_at = ? WHERE id = ?", args: [now, orderId] },
      ...active.map((row) => insertHistory({
        actorId: user.id, orderId, jobId: row.id, type: "production_status", from: row.status, to: "selesai", at: now,
      })),
    ]);
    await syncFinishedStock(db, user.id, now, active.map(({ id }) => ({ id, wasFinished: false })));
    return { id: sheetId, orderId, customerName };
  });
}
