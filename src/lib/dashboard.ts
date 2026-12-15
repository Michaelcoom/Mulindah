import "server-only";

import { getDatabase } from "@/lib/db";
import type { PaymentStatus, ProductionStatus } from "@/lib/order-values";
import type { Role } from "@/lib/roles";

type QueueJob = {
  id: string;
  orderId: number;
  customer: string;
  product: string;
  option: string | null;
  requiresDesign: 0 | 1;
  quantity: number;
  productionStatus: ProductionStatus;
  paymentStatus: PaymentStatus | null;
};

const PAID_OR_APPROVED = "i.payment_status IN ('dp', 'dibayar')";
const NEEDS_APPROVAL = "(i.payment_status IS NULL OR i.payment_status = 'belum_bayar')";
const READY_FOR_PICKUP = "j.production_status = 'selesai' AND i.payment_status = 'dibayar'";

const METRICS = {
  noInvoice: {
    label: "Nota belum dibuat", unit: "pesanan",
    sql: `SELECT COUNT(*) FROM orders o LEFT JOIN invoices i ON i.order_id = o.id WHERE i.id IS NULL`,
  },
  awaitingApproval: {
    label: "Menunggu persetujuan", unit: "SK",
    sql: `SELECT COUNT(*) FROM jobs j LEFT JOIN invoices i ON i.order_id = j.order_id
      WHERE j.production_status = 'desain' AND ${NEEDS_APPROVAL}`,
  },
  readyDesign: {
    label: "Siap desain", unit: "SK",
    sql: `SELECT COUNT(*) FROM jobs j JOIN invoices i ON i.order_id = j.order_id
      WHERE j.production_status = 'desain' AND ${PAID_OR_APPROVED}`,
  },
  photoPrint: {
    label: "Foto dalam antrean cetak", unit: "SK",
    sql: `SELECT COUNT(*) FROM jobs j JOIN product_types p ON p.id = j.product_type_id
      WHERE j.production_status = 'cetak' AND p.requires_design = 0`,
  },
  print: {
    label: "Antrean cetak", unit: "SK",
    sql: "SELECT COUNT(*) FROM jobs WHERE production_status = 'cetak'",
  },
  noFile: {
    label: "File belum ada", unit: "SK",
    sql: `SELECT COUNT(*) FROM jobs j WHERE j.production_status = 'cetak' AND NOT EXISTS (
      SELECT 1 FROM job_files f WHERE f.job_id = j.id AND f.replaced_at IS NULL AND f.pickup_removed_at IS NULL
    )`,
  },
  finished: {
    label: "Selesai dicetak", unit: "SK",
    sql: "SELECT COUNT(*) FROM jobs WHERE production_status = 'selesai'",
  },
  readyPickup: {
    label: "Siap diambil", unit: "SK",
    sql: `SELECT COUNT(*) FROM jobs j JOIN invoices i ON i.order_id = j.order_id WHERE ${READY_FOR_PICKUP}`,
  },
  needsPaymentAtPickup: {
    label: "Menunggu pelunasan", unit: "SK selesai",
    sql: `SELECT COUNT(*) FROM jobs j LEFT JOIN invoices i ON i.order_id = j.order_id
      WHERE j.production_status = 'selesai' AND (i.payment_status IS NULL OR i.payment_status <> 'dibayar')`,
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
    metrics: ["awaitingApproval", "readyDesign", "photoPrint"],
    filter: "j.production_status = 'desain'",
    sort: `CASE WHEN ${PAID_OR_APPROVED} THEN 0 ELSE 1 END, j.created_at ASC`,
  },
  kasir: {
    title: "Meja kasir", queue: "Pembuatan nota dan pengambilan", empty: "Belum ada SK untuk diproses di kasir.",
    metrics: ["noInvoice", "readyPickup", "needsPaymentAtPickup"],
    filter: "i.id IS NULL OR j.production_status = 'selesai'", sort: "j.created_at ASC",
  },
  cetak: {
    title: "Ruang cetak", queue: "Antrean cetak", empty: "Belum ada SK di antrean cetak.",
    metrics: ["print", "noFile", "finished"],
    filter: "j.production_status = 'cetak'", sort: "j.created_at ASC",
  },
} satisfies Record<Role, {
  title: string; queue: string; empty: string; metrics: (keyof typeof METRICS)[]; filter: string; sort: string;
}>;

export async function readDashboard(role: Role, page: number) {
  const db = await getDatabase();
  const view = DASHBOARDS[role];
  const readMetrics = Promise.all(view.metrics.map(async (key) => {
    const { label, unit, sql } = METRICS[key];
    return { key, label, unit, value: await db.value(sql) as number };
  }));
  const paged = role === "designer" || role === "cetak";
  const size = paged ? 20 : 8;
  const readJobs = db.all<QueueJob>(`SELECT j.id, j.order_id AS orderId, o.customer_name AS customer, p.name AS product, opt.name AS "option",
      j.quantity, p.requires_design AS requiresDesign, j.production_status AS productionStatus, i.payment_status AS paymentStatus
    FROM jobs j
    JOIN orders o ON o.id = j.order_id
    JOIN product_types p ON p.id = j.product_type_id
    LEFT JOIN product_options opt ON opt.id = j.product_option_id
    LEFT JOIN invoices i ON i.order_id = o.id
    WHERE ${view.filter}
    ORDER BY ${view.sort}, j.id
    LIMIT ? OFFSET ?`, paged ? size + 1 : size, (page - 1) * size);
  const [metrics, jobs] = await Promise.all([readMetrics, readJobs]);

  return { view, metrics, jobs: jobs.slice(0, size), hasNext: jobs.length > size };
}

const HISTORY_CURSOR = "SELECT COALESCE(MAX(id), 0) FROM history";

export async function readPrintQueueCursor() {
  return await (await getDatabase()).value(HISTORY_CURSOR) as number;
}

export async function readPrintQueueArrivals(after: number) {
  return await (await getDatabase()).get(`SELECT (${HISTORY_CURSOR}) AS cursor, COUNT(DISTINCT j.id) AS count
    FROM history h JOIN jobs j ON j.id = h.job_id AND j.order_id = h.order_id
    WHERE h.id > ? AND h.event_type = 'production_status' AND h.to_value = 'cetak'
      AND j.production_status = 'cetak'`, after) as { cursor: number; count: number };
}
