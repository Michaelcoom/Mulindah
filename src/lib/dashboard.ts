import "server-only";

import { getDatabase } from "@/lib/db";
import type { PaymentStatus, ProductionStatus } from "@/lib/order-values";
import { IN_PRODUCTION_FILTER, PRINT_QUEUE_FILTER } from "@/lib/production";
import type { DashboardRole } from "@/lib/roles";
import { filterQuery, invoiceAndDateFilter, sheetFilter, type TableFilters } from "@/lib/table-filters";

type QueueJob = {
  id: string;
  memberIds: string;
  orderId: number;
  customer: string;
  createdAt: number;
  product: string;
  option: string | null;
  requiresDesign: 0 | 1;
  catalogKey: string | null;
  quantity: number;
  productionStatus: ProductionStatus;
  paymentStatus: PaymentStatus | null;
  printedBy: string | null;
};

const PAID_OR_APPROVED = "i.effective_status IN ('dp', 'dibayar', 'bon_spesial', 'hutang')";
const NEEDS_APPROVAL = "(i.effective_status IS NULL OR i.effective_status = 'belum_bayar')";
const READY_FOR_PICKUP = "j.production_status = 'selesai' AND i.effective_status IN ('dibayar', 'bon_spesial')";
const PRINT_QUEUE_SIZE = `SELECT COUNT(*) FROM work_sheets j WHERE ${PRINT_QUEUE_FILTER}`;

const METRICS = {
  noInvoice: {
    label: "Nota belum dibuat", unit: "pesanan",
    sql: `SELECT COUNT(*) FROM orders o LEFT JOIN invoice_status i ON i.order_id = o.id WHERE i.id IS NULL`,
  },
  awaitingApproval: {
    label: "Menunggu persetujuan", unit: "SK",
    sql: `SELECT COUNT(*) FROM work_sheets j LEFT JOIN invoice_status i ON i.order_id = j.order_id
      WHERE j.production_status = 'desain' AND ${NEEDS_APPROVAL}`,
  },
  readyDesign: {
    label: "Siap desain", unit: "SK",
    sql: `SELECT COUNT(*) FROM work_sheets j JOIN invoice_status i ON i.order_id = j.order_id
      WHERE j.production_status = 'desain' AND ${PAID_OR_APPROVED}`,
  },
  readyFilePrint: {
    label: "Desain jadi dalam antrean cetak", unit: "SK",
    sql: `SELECT COUNT(*) FROM work_sheets j JOIN product_types p ON p.id = j.product_type_id
      WHERE ${PRINT_QUEUE_FILTER} AND j.direct_to_print = 1 AND p.catalog_key IS NOT 'foto'`,
  },
  print: {
    label: "Antrean cetak", unit: "SK",
    sql: PRINT_QUEUE_SIZE,
  },
  noFile: {
    label: "File belum ada", unit: "SK",
    sql: `SELECT COUNT(*) FROM work_sheets j WHERE ${PRINT_QUEUE_FILTER} AND NOT EXISTS (
      SELECT 1 FROM job_files f WHERE f.job_id IN (SELECT value FROM json_each(j.member_ids))
        AND f.replaced_at IS NULL AND f.pickup_removed_at IS NULL AND f.sash_slot IS NULL
    )`,
  },
  finished: {
    label: "Selesai dicetak", unit: "SK",
    sql: `SELECT COUNT(*) FROM work_sheets j JOIN product_types p ON p.id = j.product_type_id
      WHERE j.production_status = 'selesai' AND p.catalog_key IS NOT 'foto'`,
  },
  readyPickup: {
    label: "Siap diambil", unit: "SK",
    sql: `SELECT COUNT(*) FROM work_sheets j JOIN invoice_status i ON i.order_id = j.order_id WHERE ${READY_FOR_PICKUP}`,
  },
  needsPaymentAtPickup: {
    label: "Menunggu pelunasan", unit: "SK selesai",
    sql: `SELECT COUNT(*) FROM work_sheets j LEFT JOIN invoice_status i ON i.order_id = j.order_id
      WHERE j.production_status = 'selesai' AND (i.effective_status IS NULL OR i.effective_status NOT IN ('dibayar', 'bon_spesial'))`,
  },
};

const DASHBOARDS = {
  admin: {
    title: "Ringkasan toko", queue: "Surat kerja terbaru", empty: "Belum ada surat kerja.",
    metrics: ["noInvoice", "readyDesign", "print", "readyPickup"],
    filter: "1 = 1", sort: "j.created_at DESC",
  },
  designer: {
    title: "Ruang desain", queue: "Antrean desain", empty: "Belum ada SK di antrean desain.",
    metrics: ["awaitingApproval", "readyDesign", "readyFilePrint"],
    filter: "j.production_status = 'desain'",
    sort: `CASE WHEN ${PAID_OR_APPROVED} THEN 0 ELSE 1 END, j.created_at ASC`,
  },
  photographer: {
    title: "Ruang foto", queue: "Surat kerja foto", empty: "Belum ada surat kerja foto.",
    metrics: [], filter: "p.catalog_key = 'foto'", sort: "(j.production_status = 'foto') DESC, j.created_at DESC",
  },
  kasir: {
    title: "Meja kasir", queue: "Pembuatan nota dan pengambilan", empty: "Belum ada SK untuk diproses di kasir.",
    metrics: ["noInvoice", "readyPickup", "needsPaymentAtPickup"],
    filter: "i.id IS NULL OR j.production_status = 'selesai'", sort: "j.created_at ASC",
  },
  cetak: {
    title: "Ruang cetak", queue: "Antrean cetak", empty: "Belum ada SK di antrean cetak.",
    metrics: ["print", "noFile", "finished"],
    filter: PRINT_QUEUE_FILTER, sort: "j.created_at ASC",
  },
} satisfies Record<DashboardRole, {
  title: string; queue: string; empty: string; metrics: (keyof typeof METRICS)[]; filter: string; sort: string;
}>;

export async function readDashboard(role: DashboardRole, page: number, photographerId: number | null = null, inProduction = false, filters: TableFilters = {}) {
  const db = await getDatabase();
  const view = DASHBOARDS[role];
  const showInProduction = role === "cetak" && inProduction;
  const filter = showInProduction ? IN_PRODUCTION_FILTER : view.filter;
  const sort = filters.urut ? `j.created_at ${filters.urut === "terbaru" ? "DESC" : "ASC"}`
    : showInProduction ? "j.printed_at DESC" : view.sort;
  const sheets = sheetFilter(filters);
  const invoices = invoiceAndDateFilter(filters, "j.created_at");
  const counts = view.metrics.map((key) => `(${METRICS[key].sql}) AS "${key}"`);
  const readMetrics = db.get<Record<string, number>>(
    `SELECT (${HISTORY_CURSOR}) AS cursor${counts.length ? ", " + counts.join(", ") : ""}`);
  // Admin sees a short overview until filtering.
  const paged = role !== "admin" || filterQuery(filters).size > 0;
  const size = paged ? 20 : 8;
  const readJobs = db.all<QueueJob>(`SELECT j.id, j.member_ids AS memberIds, j.order_id AS orderId, o.customer_name AS customer, j.created_at AS createdAt, p.name AS product, opt.name AS "option",
      j.quantity, CASE WHEN j.direct_to_print = 1 THEN 0 ELSE p.requires_design END AS requiresDesign,
      p.catalog_key AS catalogKey, j.production_status AS productionStatus, i.effective_status AS paymentStatus, j.printed_by AS printedBy
    FROM work_sheets j
    JOIN orders o ON o.id = j.order_id
    JOIN product_types p ON p.id = j.product_type_id
    LEFT JOIN product_options opt ON opt.id = j.product_option_id
    LEFT JOIN invoice_status i ON i.order_id = o.id
    WHERE (${filter}) AND (? IS NULL OR o.created_by = ?)${sheets.sql}${invoices.sql}
    ORDER BY ${sort}, j.id
    LIMIT ? OFFSET ?`, photographerId, photographerId, ...sheets.args, ...invoices.args, paged ? size + 1 : size, (page - 1) * size);
  const [summary, jobs] = await Promise.all([readMetrics, readJobs]);

  const metrics = view.metrics.map((key) => ({
    key, label: METRICS[key].label, unit: METRICS[key].unit, value: summary![key],
  }));
  return { view, metrics, cursor: summary!.cursor, printQueueSize: role === "cetak" ? summary!.print : undefined,
    jobs: jobs.slice(0, size).map((job) => ({ ...job, memberIds: JSON.parse(job.memberIds) as string[] })), hasNext: jobs.length > size };
}

const HISTORY_CURSOR = "SELECT id - 1 FROM next_history_id";

export async function readQueueArrivals(role: "designer" | "kasir" | "cetak", username: string, after: number) {
  // Initial SKs from the same order need just one nota. Approval is an edge,
  // so settling an already approved deposit must not notify the designer twice.
  const matches = {
    kasir: `SELECT DISTINCT h.order_id AS id FROM history h
      WHERE h.id > ? AND h.event_type = 'production_status' AND (h.from_value IS NULL OR h.reason LIKE 'Revisi SK%')
        AND NOT EXISTS (SELECT 1 FROM invoice_status i WHERE i.order_id = h.order_id)`,
    designer: `SELECT DISTINCT h.order_id AS id FROM history h JOIN invoice_status i ON i.order_id = h.order_id
      WHERE h.id > ? AND h.event_type = 'payment_status'
        AND (h.from_value IS NULL OR h.from_value = 'belum_bayar') AND h.to_value IN ('dp', 'dibayar', 'bon_spesial', 'hutang')
        AND ${PAID_OR_APPROVED} AND EXISTS (
          SELECT 1 FROM jobs j WHERE j.order_id = h.order_id AND j.designer_username = ? COLLATE NOCASE
            AND j.production_status = 'desain'
        )`,
    cetak: `SELECT DISTINCT j.id FROM history h JOIN jobs item ON item.id = h.job_id AND item.order_id = h.order_id
      JOIN work_sheets j ON j.id = COALESCE(item.sheet_id, item.id)
      WHERE h.id > ? AND h.event_type = 'production_status' AND h.to_value = 'cetak' AND ${PRINT_QUEUE_FILTER}`,
  };
  const queueSize = role === "cetak" ? `, (${PRINT_QUEUE_SIZE}) AS queueSize` : "";
  const trackCompletion = role === "cetak" || role === "kasir";
  const completed = trackCompletion ? `, EXISTS (
    SELECT 1 FROM history WHERE id > ? AND event_type = 'production_status'
      AND from_value IN (${role === "kasir" ? "'cetak', 'selesai_cetak'" : "'cetak'"}) AND to_value = 'selesai'
  ) AS completed` : "";
  return (await getDatabase()).get(`SELECT (${HISTORY_CURSOR}) AS cursor, COUNT(*) AS count,
    ${role === "cetak" ? "NULL" : "MAX(id)"} AS orderId${queueSize}${completed} FROM (${matches[role]})`,
    ...(trackCompletion ? [after] : []), after, ...(role === "designer" ? [username] : []));
}
