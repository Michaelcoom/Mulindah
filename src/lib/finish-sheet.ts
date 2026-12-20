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
  status: ProductionStatus; updatedAt: number; orderUpdatedAt: number; invoiceId: string | null;
};

// Foto records printing. Only the Pick-Up scan makes a sheet ready and deducts stock.
export async function finishSheet(user: SessionUser, sheetId: string, revision?: number) {
  return (await getDatabase()).transaction(async (db) => {
    const rows = await db.all<SheetLine>(`SELECT j.id, j.order_id AS orderId, o.customer_name AS customerName,
      o.created_by AS createdBy, p.catalog_key AS catalogKey, j.production_status AS status,
      j.updated_at AS updatedAt, o.updated_at AS orderUpdatedAt, i.id AS invoiceId
      FROM jobs j JOIN orders o ON o.id = j.order_id JOIN product_types p ON p.id = j.product_type_id
      LEFT JOIN invoice_status i ON i.order_id = o.id
      WHERE COALESCE(j.sheet_id, j.id) = ?`, sheetId);
    const photo = user.role === "photographer";
    if (!rows.length || (!photo && user.role !== "pickup") ||
        (photo && rows.some((row) => row.createdBy !== user.id || row.catalogKey !== PHOTO_KEY))) {
      throw new OrderInputError("Surat kerja tidak ditemukan.");
    }
    if (rows.every((row) => row.status === "diambil")) throw new OrderInputError("Pesanan sudah diambil.");
    const active = rows.filter((row) => !isFinished(row.status));
    if (!active.length) throw new OrderInputError("SK sudah selesai dicetak dan siap diambil.");
    const latest = Math.max(...rows.map((row) => row.updatedAt));
    if (active.some((row) => row.status === "kasir" || (row.catalogKey === PHOTO_KEY && !row.invoiceId))) {
      throw new OrderInputError("Kasir belum membuat nota untuk SK ini.");
    }
    if (!photo && active.some((row) => row.catalogKey === PHOTO_KEY && row.status !== "selesai_cetak")) {
      throw new OrderInputError("Foto belum menandai SK ini selesai cetak.");
    }
    // Admin can reopen one item while its siblings are still waiting for the scan.
    const changing = photo ? active.filter((row) => row.status === "foto") : active;
    if (photo && (revision !== latest || !changing.length ||
        active.some((row) => row.status !== "foto" && row.status !== "selesai_cetak"))) {
      throw new OrderInputError("SK sudah berubah. Muat ulang halaman dan periksa kembali.");
    }
    if (active.some((row) => row.status === "desain")) throw new OrderInputError("SK masih dalam tahap desain.");

    const { orderId, customerName, orderUpdatedAt } = active[0];
    const now = Math.max(Date.now(), orderUpdatedAt + 1, latest + 1);
    const next = photo ? "selesai_cetak" : "selesai";
    await db.batch([
      {
        sql: `UPDATE jobs SET production_status = ?, updated_at = ?,
          printed_by = COALESCE(?, printed_by), printed_at = COALESCE(?, printed_at)
          WHERE id IN (SELECT value FROM json_each(?))`,
        args: [next, now, photo ? user.username : null, photo ? now : null, JSON.stringify(changing.map((row) => row.id))],
      },
      { sql: "UPDATE orders SET updated_at = ? WHERE id = ?", args: [now, orderId] },
      ...changing.map((row) => insertHistory({
        actorId: user.id, orderId, jobId: row.id, type: "production_status", from: row.status, to: next, at: now,
      })),
    ]);
    if (!photo) await syncFinishedStock(db, user.id, now, changing.map(({ id }) => ({ id, wasFinished: false })));
    return { id: sheetId, orderId, customerName };
  });
}
