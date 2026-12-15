import "server-only";

import type Database from "better-sqlite3";
import { getDatabase } from "@/lib/db";
import { isApproved, type PaymentStatus, type ProductionStatus } from "@/lib/order-values";

export type ProductionJob = {
  id: string;
  orderId: number;
  customerName: string;
  requiresDesign: 0 | 1;
  status: ProductionStatus;
  paymentStatus: PaymentStatus | null;
  printedBy: string | null;
};

export type JobFile = {
  id: number;
  jobId: string;
  name: string;
  size: number;
};

export function readProductionJob(db: Database.Database, jobId: string) {
  return db.prepare(`SELECT j.id, j.order_id AS orderId, o.customer_name AS customerName, j.production_status AS status, j.printed_by AS printedBy,
    p.requires_design AS requiresDesign, i.payment_status AS paymentStatus
    FROM jobs j JOIN product_types p ON p.id = j.product_type_id
    JOIN orders o ON o.id = j.order_id
    LEFT JOIN invoices i ON i.order_id = j.order_id WHERE j.id = ?`).get(jobId) as ProductionJob | undefined;
}

export function uploadRestriction(job: Pick<ProductionJob, "requiresDesign" | "status" | "paymentStatus">) {
  if (!job.requiresDesign) {
    return job.status === "diambil" ? "Pesanan sudah diambil." : null;
  }
  if (job.status !== "desain") return "Pekerjaan ini sudah keluar dari antrean desain.";
  if (!isApproved(job.paymentStatus)) return "Kasir perlu mencatat DP atau pembayaran penuh terlebih dahulu.";
  return null;
}

export function readActiveFiles(jobIds: string[]) {
  const files = new Map<string, JobFile[]>();
  if (!jobIds.length) return files;
  const rows = getDatabase().prepare(`SELECT id, job_id AS jobId, original_name AS name, size_bytes AS size
    FROM job_files WHERE replaced_at IS NULL AND job_id IN (SELECT value FROM json_each(?)) ORDER BY id`)
    .all(JSON.stringify(jobIds)) as JobFile[];
  for (const file of rows) {
    const previous = files.get(file.jobId);
    if (previous) previous.push(file);
    else files.set(file.jobId, [file]);
  }
  return files;
}

export function readRecentOperators(): string[] {
  return getDatabase().prepare(`SELECT entered_name FROM history WHERE id IN (
    SELECT MAX(id) FROM history WHERE event_type = 'print_sk' AND entered_name IS NOT NULL
    GROUP BY entered_name COLLATE NOCASE
  ) ORDER BY id DESC LIMIT 12`).pluck().all() as string[];
}
