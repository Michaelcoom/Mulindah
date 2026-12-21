import "server-only";

import { getDatabase, type DatabaseQueries } from "@/lib/db";
import { recordHistory } from "@/lib/history";
import { isApproved, type PaymentStatus, type ProductionStatus } from "@/lib/order-values";
import { PHOTO_KEY, type SashSlot } from "@/lib/catalog";

export function hasOpenedPrint(alias: "j" | "sheet") {
  return `EXISTS (
  SELECT 1 FROM history printed WHERE printed.order_id = ${alias}.order_id AND printed.job_id = ${alias}.id
    AND printed.job_revision = ${alias}.revision_number
    AND printed.event_type = 'print_sk' AND printed.entered_name IS NOT NULL AND printed.print_opened_at IS NOT NULL
)`;
}
export const HAS_OPENED_SK_PRINT = hasOpenedPrint("j");
export const PRINT_QUEUE_FILTER = `j.production_status = 'cetak' AND NOT ${HAS_OPENED_SK_PRINT}`;
export const IN_PRODUCTION_FILTER = `j.production_status = 'cetak' AND ${HAS_OPENED_SK_PRINT}`;

export type OperatorReprint = { orderId: number; revision: number; updatedAt: number; number: number };

export function readOperatorReprint(db: DatabaseQueries, jobId: string) {
  // Only operator reprints have an opening time but no new operator assignment.
  return db.get<OperatorReprint>(
    `SELECT j.order_id AS orderId, j.revision_number AS revision, j.updated_at AS updatedAt,
       (SELECT COUNT(*) + 1 FROM history h WHERE h.job_id = j.id AND h.order_id = j.order_id
         AND h.job_revision = j.revision_number AND h.event_type = 'print_sk'
         AND h.entered_name IS NULL AND h.print_opened_at IS NOT NULL) AS number
     FROM work_sheets j JOIN product_types p ON p.id = j.product_type_id
     WHERE j.id = ? AND p.catalog_key IS NOT ? AND ${IN_PRODUCTION_FILTER}`, jobId, PHOTO_KEY);
}

export async function recordOperatorReprint(actorId: number, jobId: string, preview: OperatorReprint) {
  return (await getDatabase()).transaction(async (db) => {
    const current = await readOperatorReprint(db, jobId);
    if (!current || current.orderId !== preview.orderId || current.revision !== preview.revision ||
        current.updatedAt !== preview.updatedAt || current.number !== preview.number) return false;

    const at = Date.now();
    await recordHistory(db, {
      actorId, jobId, orderId: current.orderId, jobRevision: current.revision, type: "print_sk",
      reason: `Cetak ulang ke-${current.number}`, at, printOpenedAt: at,
    });
    return true;
  });
}

export function readPrintBatch(db: DatabaseQueries, userId: number, jobId: string, printId: number) {
  return db.all<{ id: number; jobId: string; orderId: number; operator: string; opened: number | null; eligible: number }>(
    `SELECT h.id, h.job_id AS jobId, h.order_id AS orderId, h.entered_name AS operator, h.print_opened_at AS opened,
       (h.job_revision = j.revision_number AND ${PRINT_QUEUE_FILTER}) AS eligible
     FROM history first JOIN history h ON (h.id = first.id OR h.print_batch = first.print_batch)
     LEFT JOIN work_sheets j ON j.id = h.job_id AND j.order_id = h.order_id
     WHERE first.id = ? AND first.job_id = ? AND first.actor_id = ?
       AND h.order_id = first.order_id AND h.actor_id = first.actor_id
       AND h.event_type = 'print_sk' AND h.entered_name IS NOT NULL
     ORDER BY h.id`, printId, jobId, userId);
}

export type ProductionJob = {
  id: string;
  orderId: number;
  customerName: string;
  createdBy: number;
  catalogKey: string | null;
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
  sashSlot: SashSlot | null;
};

export async function readProductionJob(db: DatabaseQueries, jobId: string) {
  return await db.get(`SELECT j.id, j.order_id AS orderId, o.customer_name AS customerName, j.production_status AS status, j.printed_by AS printedBy,
    CASE WHEN j.direct_to_print = 1 THEN 0 ELSE p.requires_design END AS requiresDesign,
    o.created_by AS createdBy, p.catalog_key AS catalogKey, i.effective_status AS paymentStatus
    FROM jobs j JOIN product_types p ON p.id = j.product_type_id
    JOIN orders o ON o.id = j.order_id
    LEFT JOIN invoice_status i ON i.order_id = j.order_id WHERE j.id = ?`, jobId) as ProductionJob | undefined;
}

export async function ownsPhotoJob(db: DatabaseQueries, jobId: string, userId: number) {
  const result = await readProductionJob(db, jobId);
  return result?.catalogKey === PHOTO_KEY && result.createdBy === userId;
}

export function uploadRestriction(job: Pick<ProductionJob, "requiresDesign" | "status" | "paymentStatus">) {
  if (!job.requiresDesign) {
    return job.status === "diambil" ? "Pesanan sudah diambil." : null;
  }
  if (job.status !== "desain") return "Pekerjaan ini sudah keluar dari antrean desain.";
  if (!isApproved(job.paymentStatus)) return "Kasir perlu mencatat DP, Lunas, Bon Spesial, atau Hutang terlebih dahulu.";
  return null;
}

export async function readActiveFiles(jobIds: string[]) {
  const files = new Map<string, JobFile[]>();
  if (!jobIds.length) return files;
  const rows = await (await getDatabase()).all(`SELECT id, job_id AS jobId, original_name AS name, size_bytes AS size, sash_slot AS sashSlot
    FROM job_files WHERE replaced_at IS NULL AND pickup_removed_at IS NULL
    AND job_id IN (SELECT value FROM json_each(?)) ORDER BY id`, JSON.stringify(jobIds)) as JobFile[];
  for (const file of rows) {
    const previous = files.get(file.jobId);
    if (previous) previous.push(file);
    else files.set(file.jobId, [file]);
  }
  return files;
}

export async function readRecentOperators(): Promise<string[]> {
  return await (await getDatabase()).values(`SELECT entered_name FROM history WHERE id IN (
    SELECT MAX(id) FROM history WHERE event_type = 'print_sk' AND entered_name IS NOT NULL
    GROUP BY entered_name COLLATE NOCASE
  ) ORDER BY id DESC LIMIT 12`) as string[];
}
