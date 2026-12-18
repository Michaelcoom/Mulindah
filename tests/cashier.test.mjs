import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

// Resolve the Next.js server module marker and project aliases in Node's test runner.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { shortCircuit: true, url: "data:text/javascript," };
    if (specifier.startsWith("@/lib/")) return next(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    return next(specifier, context);
  },
});

const { getDatabase } = await import("../src/lib/db.ts");
const { createOrder, createInvoice, readInvoice, readOrder } = await import("../src/lib/orders.ts");
const { correctInvoicePrices, reviseJob } = await import("../src/lib/order-corrections.ts");
const { readDashboard, readQueueArrivals } = await import("../src/lib/dashboard.ts");
const directory = mkdtempSync(join(tmpdir(), "mulindah-cashier-"));
process.env.SHOP_DATA_DIR = directory;
delete process.env.TURSO_DATABASE_URL;
delete process.env.TURSO_AUTH_TOKEN;
delete process.env.VERCEL;
const db = await getDatabase();
after(() => {
  db.close();
  rmSync(directory, { recursive: true, force: true });
});

const designer = { id: 1, username: "designer", role: "designer" };
const kasir = { id: 2, username: "kasir", role: "kasir" };
for (const user of [designer, kasir]) {
  await db.run("INSERT INTO users (id, username, password_hash, role, created_at, updated_at) VALUES (?, ?, '', ?, 1, 1)",
    user.id, user.username, user.role);
}
const productTypeId = await db.value("SELECT id FROM product_types WHERE catalog_key = 'baliho'");
const item = { productTypeId, optionId: null, width: 10, height: 20, unit: "cm", quantity: 2, notes: "",
  specifications: { values: { "status-desain": "Desain Jadi" } } };

async function orderWithPrices(items) {
  const id = await createOrder(designer, "Contoh", "", crypto.randomUUID(), items);
  const { order, jobs } = await readOrder(id);
  const form = new FormData();
  form.set("orderRevision", order.updatedAt);
  form.set("paymentStatus", "belum_bayar");
  for (const job of jobs) form.set(`price:${job.id}`, "10000");
  return { id, jobs, form };
}

test("Desain Jadi waits for a valid nota, releases one grouped sheet and waits again after revision", async () => {
  const { id, jobs, form } = await orderWithPrices([item, item]);
  const queued = async (role) => (await readDashboard(role, 1)).jobs.filter((job) => job.orderId === id).length;
  assert.equal(await queued("kasir"), 1);
  assert.equal(await queued("designer"), 0);
  assert.equal(await queued("cetak"), 0);
  const { cursor } = await readDashboard("cetak", 1);
  form.set("discount", "40001");
  await assert.rejects(createInvoice(kasir, id, form), /Diskon/);
  assert.equal(await queued("cetak"), 0);
  form.set("discount", "1500");
  const saved = await createInvoice(kasir, id, form);
  assert.equal(await queued("kasir"), 0);
  assert.equal(await queued("cetak"), 1);
  assert.equal((await readQueueArrivals("cetak", "operator", cursor)).count, 1);

  const revision = new FormData();
  revision.set("revision", saved.revision);
  revision.set("customer", "Contoh");
  revision.set("voidInvoice", saved.id);
  for (const [key, value] of Object.entries({ product: productTypeId, width: 10, height: 20, unit: "cm", quantity: 3, revision: saved.revision })) {
    revision.set(`${jobs[0].id}:${key}`, value);
  }
  await reviseJob(designer, id, jobs[0].id, revision);
  assert.deepEqual((await readOrder(id)).jobs.map((job) => job.productionStatus), ["kasir", "kasir"]);
  assert.equal(await queued("cetak"), 0);
});

test("Discount changes preserve unit prices, actual money received and remaining design work", async () => {
  const { id, jobs, form } = await orderWithPrices([item, { ...item, specifications: { values: { "status-desain": "Desain" } } }]);
  form.set("paymentStatus", "dibayar");
  form.set("paymentMethod", "tunai");
  form.set("discount", "3000");
  const saved = await createInvoice(kasir, id, form);
  assert.deepEqual((await readOrder(id)).jobs.map((job) => job.productionStatus), ["cetak", "desain"]);
  assert.equal(await db.value("SELECT production_status FROM work_sheets WHERE order_id = ?", id), "desain");
  form.set("invoiceId", saved.id);
  form.set("revision", saved.revision);
  form.set("orderRevision", saved.revision);
  form.set("discount", "5000");
  await correctInvoicePrices(kasir.id, id, form);
  const { invoice, prices } = await readInvoice(id);
  assert.equal(invoice.discount, 5000);
  assert.equal(invoice.total, 35000);
  assert.equal(invoice.paid, 37000);
  assert.equal(prices.get(jobs[0].id), 10000);
  assert.equal(await db.value("SELECT COUNT(*) FROM payment_transactions WHERE invoice_id = ?", saved.id), 1);
});
