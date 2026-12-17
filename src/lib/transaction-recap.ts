import "server-only";

import { getDatabase, type SqlStatement } from "@/lib/db";
import { PAYMENT_METHOD, type PaymentMethod, type PaymentStatus } from "@/lib/order-values";

export function paymentChanges(entry: {
  invoiceId: string; actorId: number; amount: number; method: PaymentMethod | null; at: number; adjustment?: boolean;
}): SqlStatement[] {
  if (entry.amount === 0) return [];
  const kind = entry.adjustment || entry.amount < 0 ? "adjustment" : "payment";
  return [{
    sql: `INSERT INTO payment_transactions (invoice_id, actor_id, amount, method, kind, created_at)
      VALUES (?, ?, ?, ?, ?, ?)`,
    args: [entry.invoiceId, entry.actorId, entry.amount, entry.amount > 0 ? entry.method : null, kind, entry.at],
  }];
}

export const transactionLabels = { invoice: "Nota dibuat", payment: "Pembayaran", adjustment: "Koreksi pembayaran", refund: "Pengembalian dana" };

type Transaction = {
  id: number;
  kind: keyof typeof transactionLabels;
  orderId: number;
  invoiceId: string;
  customer: string;
  status: PaymentStatus | "batal";
  bon: number;
  hiddenInvoice: number;
  actor: string;
  date: number;
  amount: number;
  method: PaymentMethod | null;
};

type Totals = { bonTotal: number; invoiceTotal: number; paymentTotal: number; invoiceCount: number; entryCount: number; paymentHistoryStart: number; methodSummary: string };
type RecapRow = Totals & (Transaction | { id: null });

function paymentBreakdown(summary: string) {
  const amounts = JSON.parse(summary) as Record<string, [number, number]>;
  const methods: [string, string][] = Object.entries(PAYMENT_METHOD).filter(([key]) =>
    key !== "hutang" && (key !== "transfer" || amounts.transfer));
  if (amounts.unknown) methods.push(["unknown", "Tanpa jenis pembayaran"]);
  return methods.map(([key, label]) => {
    const [received, deducted] = amounts[key] ?? [0, 0];
    return { key, label, received, deducted, net: received - deducted };
  });
}

export const RECAP_PAGE_SIZE = 25;

// A null page exports the full period from the same snapshot as the totals.
export async function readTransactionRecap(start: number, end: number, page: number | null, hidden = false) {
  const db = await getDatabase();
  const rows = await db.all<RecapRow>(`WITH entries AS (
      SELECT order_id AS id, 'invoice' AS kind, order_id AS orderId, id AS invoiceId,
        created_by AS actorId, created_at AS date, total_amount AS amount,
        CASE WHEN hutang THEN effective_method END AS method, effective_status AS status,
        CASE WHEN bon_spesial THEN total_amount - paid_amount ELSE 0 END AS bon, recap_hidden_by IS NOT NULL AS hiddenInvoice
      FROM invoice_status WHERE created_at >= ? AND created_at < ? AND (recap_hidden_by IS NOT NULL) = ?
      UNION ALL
      SELECT p.id, p.kind, i.order_id, p.invoice_id, p.actor_id, p.created_at, p.amount, p.method,
        CASE WHEN i.voided_at IS NOT NULL THEN 'batal' WHEN i.hutang THEN 'hutang' WHEN i.bon_spesial THEN 'bon_spesial' ELSE i.payment_status END, 0,
        i.recap_hidden_by IS NOT NULL
      FROM payment_transactions p JOIN invoices i ON i.id = p.invoice_id
      WHERE p.created_at >= ? AND p.created_at < ? AND (p.recap_hidden_by IS NOT NULL OR i.recap_hidden_by IS NOT NULL) = ?
    ), by_method AS (
      SELECT COALESCE(method, 'unknown') AS method,
        SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END) AS received,
        SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END) AS deducted
      FROM entries WHERE kind <> 'invoice' GROUP BY method
    ), totals AS (
      SELECT COALESCE(SUM(CASE WHEN kind = 'invoice' THEN amount END), 0) AS invoiceTotal, COALESCE(SUM(bon), 0) AS bonTotal,
        COALESCE(SUM(CASE WHEN kind <> 'invoice' THEN amount END), 0) AS paymentTotal,
        (SELECT json_group_object(method, json_array(received, deducted)) FROM by_method) AS methodSummary,
        COUNT(CASE WHEN kind = 'invoice' THEN 1 END) AS invoiceCount, COUNT(*) AS entryCount,
        (SELECT started_at FROM payment_history_start WHERE id = 1) AS paymentHistoryStart
      FROM entries
    ), page AS (
      SELECT * FROM entries ORDER BY date DESC, id DESC, kind LIMIT ? OFFSET ?
    )
    SELECT totals.*, page.id, page.kind, page.orderId, page.invoiceId, page.date, page.amount, page.method,
      page.status, page.bon, page.hiddenInvoice, o.customer_name AS customer, u.username AS actor
    FROM totals LEFT JOIN page ON 1 = 1
    LEFT JOIN orders o ON o.id = page.orderId LEFT JOIN users u ON u.id = page.actorId
    ORDER BY page.date DESC, page.id DESC, page.kind`,
    start, end, Number(hidden), start, end, Number(hidden), page === null ? -1 : RECAP_PAGE_SIZE, page === null ? 0 : (page - 1) * RECAP_PAGE_SIZE);

  const { invoiceTotal, bonTotal, paymentTotal, invoiceCount, entryCount, paymentHistoryStart } = rows[0];
  return {
    invoiceTotal, bonTotal, paymentTotal, invoiceCount, paymentHistoryStart,
    methods: paymentBreakdown(rows[0].methodSummary),
    lastPage: Math.max(1, Math.ceil(entryCount / RECAP_PAGE_SIZE)),
    transactions: rows.filter((row): row is Totals & Transaction => row.id !== null),
  };
}
