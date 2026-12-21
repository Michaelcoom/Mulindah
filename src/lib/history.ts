import "server-only";

import type { DatabaseQueries, SqlStatement } from "@/lib/db";

type HistoryEvent = {
  actorId: number;
  orderId: number;
  jobId?: string;
  jobRevision?: number;
  printBatch?: string;
  printOpenedAt?: number;
  type: "payment_status" | "production_status" | "print_sk" | "print_nota" | "admin_edit";
  from?: string;
  to?: string;
  enteredName?: string;
  reason?: string;
  at: number;
};

export function insertHistory(event: HistoryEvent): SqlStatement {
  return {
    sql: `INSERT INTO history (id, actor_id, order_id, job_id, event_type, from_value, to_value,
      entered_name, reason, created_at, job_revision, print_batch, print_opened_at)
      VALUES ((SELECT id FROM next_history_id), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [event.actorId, event.orderId, event.jobId ?? null, event.type, event.from ?? null,
      event.to ?? null, event.enteredName ?? null, event.reason ?? null, event.at, event.jobRevision ?? 0, event.printBatch ?? null,
      event.printOpenedAt ?? null],
  };
}

export function recordHistory(db: DatabaseQueries, event: HistoryEvent) {
  const { sql, args } = insertHistory(event);
  return db.run(sql, ...args);
}
