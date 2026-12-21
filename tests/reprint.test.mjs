import assert from "node:assert/strict";
import { test } from "node:test";
import { db } from "./shop-db.mjs";

const { readOperatorReprint, recordOperatorReprint } = await import("../src/lib/production.ts");
const { recordHistory } = await import("../src/lib/history.ts");
await db.run("INSERT INTO users (id, username, password_hash, role, created_at, updated_at) VALUES (1, 'staff', '', 'cetak', 1, 1)");
await db.run("INSERT INTO orders (id, customer_name, created_by, created_at, updated_at) VALUES (1, 'Test', 1, 1, 1)");

async function addJob(id, sheet = id, product = "x-banner") {
  await db.run(`INSERT INTO jobs (id, order_id, product_type_id, width, height, quantity, production_status,
    designer_username, created_at, updated_at, sheet_id, printed_by, printed_at)
    VALUES (?, 1, (SELECT id FROM product_types WHERE catalog_key = ?), 1, 1, 1, 'cetak', 'staff', 1, 2, ?, 'Rina', 2)`,
    id, product, sheet);
}

function print(jobId, options = {}) {
  return recordHistory(db, { actorId: 1, orderId: 1, jobId, type: "print_sk", at: 2, ...options });
}

test("Only opened operator prints qualify, with one counter per SK, independent of the original batch", async () => {
  await addJob("SK-1");
  await addJob("SK-2", "SK-1");
  await addJob("SK-3");
  await print("SK-1"); // Other roles can print without starting production.
  await print("SK-1", { enteredName: "Rina" });
  assert.equal(await readOperatorReprint(db, "SK-1"), undefined);
  for (const id of ["SK-1", "SK-3"]) {
    await print(id, { enteredName: "Rina", printOpenedAt: 2, printBatch: "batch" });
  }
  assert.equal(await readOperatorReprint(db, "SK-2"), undefined);
  const jobs = () => db.all("SELECT * FROM jobs ORDER BY id");
  const before = await jobs();
  const preview = await readOperatorReprint(db, "SK-1");
  assert.equal(preview.number, 1);
  assert.deepEqual(await readOperatorReprint(db, "SK-1"), preview);
  const attempts = await Promise.all([recordOperatorReprint(1, "SK-1", preview), recordOperatorReprint(1, "SK-1", preview)]);
  assert.deepEqual(attempts.sort(), [false, true]);
  const second = await readOperatorReprint(db, "SK-1");
  assert.equal(second.number, 2);
  assert.equal(await recordOperatorReprint(1, "SK-1", second), true);
  assert.equal((await readOperatorReprint(db, "SK-1")).number, 3);
  assert.equal((await readOperatorReprint(db, "SK-3")).number, 1);
  assert.deepEqual(await jobs(), before);
});

test("Revisions reset numbering and stale or completed sheets cannot be reprinted", async () => {
  await addJob("SK-4");
  await print("SK-4", { enteredName: "Rina", printOpenedAt: 2 });
  const original = await readOperatorReprint(db, "SK-4");
  assert.equal(await recordOperatorReprint(1, "SK-4", original), true);
  await db.run("UPDATE jobs SET revision_number = 1 WHERE id = 'SK-4'");
  assert.equal(await readOperatorReprint(db, "SK-4"), undefined);
  await print("SK-4", { jobRevision: 1, enteredName: "Rina", printOpenedAt: 3 });
  const revised = await readOperatorReprint(db, "SK-4");
  assert.equal(revised.number, 1);
  assert.equal(await recordOperatorReprint(1, "SK-4", original), false);
  await db.run("UPDATE jobs SET production_status = 'selesai' WHERE id = 'SK-4'");
  assert.equal(await recordOperatorReprint(1, "SK-4", revised), false);
  await addJob("SK-5", "SK-5", "foto");
  await print("SK-5", { enteredName: "Rina", printOpenedAt: 2 });
  assert.equal(await readOperatorReprint(db, "SK-5"), undefined);
});
