import "server-only";

import type { DatabaseTransaction, SqlStatement } from "@/lib/db";
import type { StockItem } from "@/lib/inventory";
import type { ProductionStatus } from "@/lib/order-values";
import { OrderInputError } from "@/lib/orders";

export function isFinished(status: ProductionStatus) {
  return status === "selesai" || status === "diambil";
}

type Line = {
  id: string; sheet: string; productId: number; variant: string;
  quantity: number; status: ProductionStatus; previousItem: number | null;
  previousVariant: string | null; previousUnits: number; previousRate: number;
};

// Run inside the same write transaction as the scan or admin edit, after updating jobs.
// Each job line remembers its original rate. Multiple lines can share a printed SK.
export async function syncFinishedStock(tx: DatabaseTransaction, actor: number, at: number,
  changes: { id: string; wasFinished: boolean }[]) {
  if (!changes.length) return;
  const lines = await tx.all<Line>(`
    SELECT j.id, COALESCE(j.sheet_id, j.id) AS sheet, j.product_type_id AS productId, v.variant,
      j.quantity, j.production_status AS status, a.item_id AS previousItem, a.variant AS previousVariant,
      a.quantity AS previousUnits, a.per_unit AS previousRate
    FROM json_each(?) x JOIN jobs j ON j.id = json_extract(x.value, '$.id')
    JOIN job_variants v ON v.id = j.id LEFT JOIN stock_allocations a ON a.job_id = j.id
    WHERE a.job_id IS NOT NULL OR (json_extract(x.value, '$.wasFinished') = 0
      AND EXISTS (SELECT 1 FROM stock_items i WHERE i.product_type_id = j.product_type_id AND i.active = 1))`,
    JSON.stringify(changes));
  // No retroactive deductions for work completed before tracking was enabled.
  if (!lines.length) return;
  const items = await tx.all<StockItem>(`SELECT * FROM stock_levels
    WHERE productId IN (SELECT value FROM json_each(?)) OR id IN (SELECT value FROM json_each(?))`,
    JSON.stringify([...new Set(lines.map((line) => line.productId))]),
    JSON.stringify(lines.map((line) => line.previousItem).filter(Boolean)));
  const byId = new Map(items.map((item) => [item.id, item]));
  const rules = new Map(items.filter((item) => item.active).map((item) => [`${item.productId}:${item.variant}`, item]));
  const updates: SqlStatement[] = [];
  const movements = new Map<string, { item: StockItem; sheet: string; delta: number; correction: boolean }>();
  function adjust(item: StockItem, line: Line, delta: number) {
    const key = `${line.sheet}:${item.id}`;
    const movement = movements.get(key) ?? { item, sheet: line.sheet, delta: 0, correction: false };
    movement.delta += delta;
    movement.correction ||= line.previousItem !== null;
    movements.set(key, movement);
  }

  for (const line of lines) {
    const previous = line.previousItem === null ? undefined : byId.get(line.previousItem);
    const { variant } = line;
    const same = previous?.productId === line.productId && line.previousVariant === variant;
    const next = !isFinished(line.status) ? undefined : same ? previous :
      rules.get(`${line.productId}:${variant}`) ?? rules.get(`${line.productId}:`);
    if (previous && next && same && line.previousUnits === line.quantity) continue;
    if (previous) adjust(previous, line, line.previousUnits * line.previousRate);
    if (next) {
      const rate = same ? line.previousRate : next.perUnit;
      adjust(next, line, -line.quantity * rate);
      updates.push({
        sql: `INSERT INTO stock_allocations (job_id, item_id, variant, quantity, per_unit) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(job_id) DO UPDATE SET item_id = excluded.item_id, variant = excluded.variant,
            quantity = excluded.quantity, per_unit = excluded.per_unit`,
        args: [line.id, next.id, variant, line.quantity, rate],
      });
    } else if (previous) {
      updates.push({ sql: "DELETE FROM stock_allocations WHERE job_id = ?", args: [line.id] });
    }
  }

  for (const { item, sheet, delta, correction } of movements.values()) {
    if (!delta) continue;
    item.balance += delta;
    if (!Number.isSafeInteger(delta) || !Number.isSafeInteger(item.balance)) {
      throw new OrderInputError("Jumlah produk terlalu besar. Periksa jumlah pada SK.");
    }
    updates.push(
      { sql: "UPDATE stock_items SET revision = revision + 1 WHERE id = ?", args: [item.id] },
      { sql: `INSERT INTO stock_movements (item_id, actor_id, kind, delta, balance, sheet_id, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [item.id, actor, correction ? "koreksi" : "keluar", delta, item.balance, sheet, at] },
    );
  }
  if (updates.length) await tx.batch(updates);
}
