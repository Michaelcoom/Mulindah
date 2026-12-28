import assert from "node:assert/strict";
import { test } from "node:test";
import { db } from "./shop-db.mjs";

const { createOrder, createInvoice, readInvoice, readOrder } = await import("../src/lib/orders.ts");
const { correctInvoicePrices, reviseJob } = await import("../src/lib/order-corrections.ts");
const { readDashboard, readQueueArrivals } = await import("../src/lib/dashboard.ts");
const { finishSheet } = await import("../src/lib/finish-sheet.ts");
const { readRupiah, optionalUnitPrice } = await import("../src/lib/form-values.ts");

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

test("Rupiah fields accept grouped whole amounts without changing their value", () => {
  assert.equal(readRupiah("1,250,000"), 1250000);
  assert.equal(readRupiah("1250000"), 1250000);
  assert.equal(readRupiah("0"), 0);
  for (const input of ["", "12,34", "2,000.50", "-1", "1e4", "9,007,199,254,740,992"]) {
    assert.equal(readRupiah(input), null);
  }
  const form = new FormData();
  form.set("unitPrice", "50,000");
  assert.deepEqual(optionalUnitPrice(form), { price: 50000 });
  form.set("unitPrice", "");
  assert.deepEqual(optionalUnitPrice(form), { price: null });
});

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

test("Pick-Up can still finish regular Cetak work after nota creation", async () => {
  const { id, jobs, form } = await orderWithPrices([item, item]);
  const pickup = { id: 3, username: "pickup", role: "pickup" };
  await db.run("INSERT INTO users (id, username, password_hash, role, role_override, created_at, updated_at) VALUES (3, 'pickup', '', 'cetak', 'pickup', 1, 1)");
  const { sheetId } = jobs[0];
  await assert.rejects(finishSheet(pickup, sheetId), /belum membuat nota/);
  await createInvoice(kasir, id, form);
  await assert.rejects(finishSheet({ ...designer, role: "photographer" }, sheetId, jobs[0].updatedAt), /tidak ditemukan/);
  const result = await finishSheet(pickup, sheetId);
  assert.equal(result.orderId, id);
  assert.ok((await readOrder(id)).jobs.every((line) => line.productionStatus === "selesai" && line.printedBy === null));
  await assert.rejects(finishSheet(pickup, sheetId), /sudah selesai/);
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

test("New notas combine standard, special and manual prices before discount and preserve saved amounts", async () => {
  const banner = await db.value("SELECT id FROM product_types WHERE catalog_key = 'x-banner'");
  const line = (bahan) => ({ ...item, productTypeId: banner, specifications: { values: { bahan } } });
  const { id, jobs, form } = await orderWithPrices([line("Albatros"), line("Baliho"), { ...item, width: 301, height: 301 }]);
  const defaults = async () => (await readOrder(id, undefined, true)).jobs.map((job) => job.defaultPrice);
  assert.deepEqual(await defaults(), [200000, 125000, null]);
  await db.run("UPDATE product_rates SET unit_price = NULL WHERE product_type_id = ?", banner);
  assert.deepEqual(await defaults(), [null, null, null]);
  await db.run("UPDATE product_types SET unit_price = 50000 WHERE id = ?", banner);
  assert.deepEqual(await defaults(), [50000, 50000, null]);
  const { changeStock } = await import("../src/lib/inventory.ts");
  for (const [variant, perUnit, unitPrice] of [["", 3, 60000], ["Albatros", 2, 75000]]) {
    const stock = new FormData();
    const fields = { action: "create", productId: banner, variant, perUnit, unitPrice, minimum: 0, initial: 0 };
    for (const [name, value] of Object.entries(fields)) stock.set(name, value);
    assert.ok((await changeStock({ ...designer, role: "admin" }, stock)).message);
  }
  assert.deepEqual(await defaults(), [75000, 60000, null]);
  assert.equal((await readOrder(id)).jobs[0].defaultPrice, undefined);
  form.delete(`price:${jobs[0].id}`);
  form.set(`standard:${jobs[0].id}`, "60000");
  await assert.rejects(createInvoice(kasir, id, form), /sudah berubah/);
  form.set(`standard:${jobs[0].id}`, "75000");
  form.set(`price:${jobs[1].id}`, "55,000");
  form.set("discount", "15000");
  await createInvoice(kasir, id, form);
  assert.deepEqual(await defaults(), [75000, 60000, null]);
  await db.run("UPDATE stock_items SET unit_price = 99999 WHERE product_type_id = ?", banner);
  const { invoice, prices } = await readInvoice(id);
  assert.deepEqual(jobs.map((job) => prices.get(job.id)), [75000, 55000, 10000]);
  assert.equal(invoice.total, 265000);
  assert.equal(invoice.discount, 15000);
});

test("An explicit zero subjenis price is valid and clearing it restores the product price", async () => {
  const option = await db.run("INSERT INTO product_options(product_type_id, name, unit_price) VALUES (?, 'Contoh', 0)", productTypeId);
  await db.run("UPDATE product_types SET unit_price = 25000 WHERE id = ?", productTypeId);
  const optionId = Number(option.lastInsertRowid);
  const { id, jobs, form } = await orderWithPrices([{ ...item, optionId }, item]);
  const defaults = async () => (await readOrder(id, undefined, true)).jobs.map((job) => job.defaultPrice);
  assert.deepEqual(await defaults(), [0, 25000]);
  jobs.forEach((job, i) => {
    form.delete(`price:${job.id}`);
    form.set(`standard:${job.id}`, i === 0 ? "0" : "25000");
  });
  await createInvoice(kasir, id, form);
  await db.run("UPDATE product_options SET unit_price = NULL WHERE id = ?", optionId);
  assert.deepEqual(await defaults(), [25000, 25000]);
  assert.equal((await readInvoice(id)).invoice.total, 50000);
});
