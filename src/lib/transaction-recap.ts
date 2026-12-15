import "server-only";

import { getDatabase, type DatabaseQueries } from "@/lib/db";
import type { PaymentMethod } from "@/lib/order-values";

export async function recordPaymentChange(db: DatabaseQueries, entry: {
  invoiceId: string; actorId: number; amount: number; method: PaymentMethod | null; at: number; adjustment?: boolean;
}) {
  if (entry.amount === 0) return;
  const kind = entry.adjustment || entry.amount < 0 ? "adjustment" : "payment";
  await db.run(`INSERT INTO payment_transactions (invoice_id, actor_id, amount, method, kind, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`, entry.invoiceId, entry.actorId, entry.amount,
  entry.amount > 0 ? entry.method : null, kind, entry.at);
}

type Transaction = {
  id: number;
  kind: "invoice" | "payment" | "adjustment";
  orderId: number;
  invoiceId: string;
  customer: string;
  actor: string;
  date: number;
  amount: number;
  method: PaymentMethod | null;
};

type Totals = { invoiceTotal: number; paymentTotal: number; invoiceCount: number; entryCount: number; paymentHistoryStart: number };
type RecapRow = Totals & (Transaction | { id: null });

export const RECAP_PAGE_SIZE = 25;

export async function readTransactionRecap(start: number, end: number, page: number) {
  const db = await getDatabase();
  const rows = await db.all<RecapRow>(`WITH entries AS (
      SELECT order_id AS id, 'invoice' AS kind, order_id AS orderId, id AS invoiceId,
        created_by AS actorId, created_at AS date, total_amount AS amount, NULL AS method
      FROM invoices WHERE created_at >= ? AND created_at < ?
      UNION ALL
      SELECT p.id, p.kind, i.order_id, p.invoice_id, p.actor_id, p.created_at, p.amount, p.method
      FROM payment_transactions p JOIN invoices i ON i.id = p.invoice_id
      WHERE p.created_at >= ? AND p.created_at < ?
    ), totals AS (
      SELECT COALESCE(SUM(CASE WHEN kind = 'invoice' THEN amount END), 0) AS invoiceTotal,
        COALESCE(SUM(CASE WHEN kind <> 'invoice' THEN amount END), 0) AS paymentTotal,
        COUNT(CASE WHEN kind = 'invoice' THEN 1 END) AS invoiceCount, COUNT(*) AS entryCount,
        (SELECT started_at FROM payment_history_start WHERE id = 1) AS paymentHistoryStart
      FROM entries
    ), page AS (
      SELECT * FROM entries ORDER BY date DESC, id DESC, kind LIMIT ? OFFSET ?
    )
    SELECT totals.*, page.id, page.kind, page.orderId, page.invoiceId, page.date, page.amount, page.method,
      o.customer_name AS customer, u.username AS actor
    FROM totals LEFT JOIN page ON 1 = 1
    LEFT JOIN orders o ON o.id = page.orderId LEFT JOIN users u ON u.id = page.actorId
    ORDER BY page.date DESC, page.id DESC, page.kind`, start, end, start, end, RECAP_PAGE_SIZE, (page - 1) * RECAP_PAGE_SIZE);

  const { invoiceTotal, paymentTotal, invoiceCount, entryCount, paymentHistoryStart } = rows[0];
  return {
    invoiceTotal, paymentTotal, invoiceCount, paymentHistoryStart,
    lastPage: Math.max(1, Math.ceil(entryCount / RECAP_PAGE_SIZE)),
    transactions: rows.filter((row): row is Totals & Transaction => row.id !== null),
  };
}
