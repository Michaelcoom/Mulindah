import "server-only";

import type Database from "better-sqlite3";

type HistoryEvent = {
  actorId: number;
  orderId: number;
  jobId?: string;
  type: "payment_status" | "production_status" | "print_sk" | "print_nota" | "admin_edit";
  from?: string;
  to?: string;
  enteredName?: string;
  reason?: string;
  at: number;
};

export function recordHistory(db: Database.Database, event: HistoryEvent) {
  return db.prepare(`INSERT INTO history (actor_id, order_id, job_id, event_type, from_value, to_value,
    entered_name, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(event.actorId, event.orderId, event.jobId ?? null, event.type, event.from ?? null,
      event.to ?? null, event.enteredName ?? null, event.reason ?? null, event.at);
}
