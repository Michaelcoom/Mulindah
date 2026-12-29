import assert from "node:assert/strict";
import { test } from "node:test";
import { db } from "./shop-db.mjs";

const { createOrder, createInvoice, listOrders, readOrder } = await import("../src/lib/orders.ts");
const { readDashboard } = await import("../src/lib/dashboard.ts");
const { filterQuery, readTableFilters } = await import("../src/lib/table-filters.ts");

const designer = { id: 2, username: "designer", role: "designer" };
const kasir = { id: 1, username: "kasir", role: "kasir" };
for (const user of [kasir, designer]) {
  await db.run("INSERT INTO users (id, username, password_hash, role, created_at, updated_at) VALUES (?, ?, '', ?, 1, 1)",
    user.id, user.username, user.role);
}
const type = async (key) => Number(await db.value("SELECT id FROM product_types WHERE catalog_key = ?", key));
const mug = await type("mug"), pin = await type("tali-id");

async function order(name, products, payment, status, createdAt) {
  const id = await createOrder(designer, name, "", crypto.randomUUID(), products.map((productTypeId) => ({
    productTypeId, optionId: null, width: null, height: null, unit: null, quantity: 1, notes: "", specifications: { values: {} } })));
  if (payment) {
    const { order: current, jobs } = await readOrder(id);
    const form = new FormData();
    form.set("orderRevision", current.updatedAt);
    form.set("paymentStatus", payment);
    if (payment !== "belum_bayar") form.set("paymentMethod", payment === "hutang" ? "hutang" : "tunai");
    for (const job of jobs) form.set(`price:${job.id}`, "10000");
    await createInvoice(kasir, id, form);
  }
  if (status) await db.run("UPDATE jobs SET production_status = ? WHERE order_id = ?", status, id);
  await db.run("UPDATE orders SET created_at = ? WHERE id = ?", createdAt, id);
  await db.run("UPDATE jobs SET created_at = ? WHERE order_id = ?", createdAt, id);
  return id;
}

// Shop days are UTC+8: 2 March there starts at 16:00 UTC on 1 March.
await order("Lunas", [mug], "dibayar", "selesai", Date.parse("2026-03-01T15:59:59.999Z"));
await order("Hutang", [pin], "hutang", "selesai", Date.parse("2026-03-01T16:00:00Z"));
await order("Bon", [mug, pin], "belum_bayar", "selesai", Date.parse("2026-03-02T15:59:59.999Z"));
await db.run("UPDATE invoices SET bon_spesial = 1 WHERE order_id = (SELECT id FROM orders WHERE customer_name = 'Bon')");
await order("Baru", [mug], null, "desain", Date.parse("2026-03-02T16:00:00Z"));
await order("Diambil", [pin], "dibayar", "diambil", Date.parse("2026-03-04T00:00:00Z"));

const orders = async (params, query = "") =>
  (await listOrders(query, 1, null, readTableFilters(params))).orders.map((o) => o.customerName);
const queue = async (params, role = "kasir") =>
  (await readDashboard(role, 1, null, false, readTableFilters(params))).jobs.map((j) => j.customer);

test("Pesanan filters by payment, status, jenis and shop day, and sorts by date", async () => {
  assert.deepEqual(await orders({}), ["Diambil", "Baru", "Bon", "Hutang", "Lunas"]);
  assert.deepEqual(await orders({ urut: "terlama" }), ["Lunas", "Hutang", "Bon", "Baru", "Diambil"]);
  assert.deepEqual(await orders({ bayar: "dibayar" }), ["Diambil", "Lunas"]);
  assert.deepEqual(await orders({ bayar: "hutang" }), ["Hutang"]);
  assert.deepEqual(await orders({ bayar: "bon_spesial" }), ["Bon"]);
  assert.deepEqual(await orders({ bayar: "tanpa_nota" }), ["Baru"]);
  assert.deepEqual(await orders({ status: "selesai", jenis: String(mug) }), ["Bon", "Lunas"]);
  assert.deepEqual(await orders({ dari: "2026-03-02", sampai: "2026-03-02" }), ["Bon", "Hutang"]);
  assert.deepEqual(await orders({ dari: "2026-03-02", sampai: "2026-03-01" }), ["Bon", "Hutang", "Lunas"]);
  assert.deepEqual(await orders({ bayar: "dibayar" }, "lun"), ["Lunas"]);
});

test("Jenis and status must match on the same SK", async () => {
  const id = await order("Campur", [mug, pin], "dibayar", "selesai", Date.parse("2026-04-01T00:00:00Z"));
  await db.run("UPDATE jobs SET production_status = 'diambil' WHERE order_id = ? AND product_type_id = ?", id, mug);
  assert.deepEqual(await orders({ status: "diambil", jenis: String(mug) }), ["Campur"]);
  assert.deepEqual(await orders({ status: "diambil", jenis: String(pin) }), ["Diambil"]);
  await db.run("UPDATE jobs SET production_status = 'diambil' WHERE order_id = ?", id);
});

test("Dashboard filters stay inside the role's queue and keep its usual order by default", async () => {
  assert.deepEqual(await queue({}), ["Lunas", "Hutang", "Bon", "Bon", "Baru"]);
  assert.deepEqual(await queue({ bayar: "dibayar" }), ["Lunas"]);
  assert.deepEqual(await queue({ status: "selesai", jenis: String(pin), urut: "terbaru" }), ["Bon", "Hutang"]);
  assert.deepEqual(await queue({ dari: "2026-03-03" }), ["Baru"]);
  assert.deepEqual(await queue({ bayar: "hutang" }, "admin"), ["Hutang"]);
});

test("Print filters separate waiting SKs from SKs being printed, and Admin can page through filtered results", async () => {
  for (let i = 0; i < 21; i++) await order("Cetak", [mug], "dibayar", "cetak", Date.parse("2026-05-01T00:00:00Z") + i);
  const read = (params, page) => readDashboard("admin", page, null, false, readTableFilters(params));
  assert.equal((await read({}, 1)).jobs.length, 8);
  const first = await read({ status: "cetak" }, 1);
  assert.deepEqual([first.jobs.length, first.hasNext, (await read({ status: "cetak" }, 2)).jobs.length], [20, true, 1]);
  assert.equal((await read({ status: "proses" }, 1)).jobs.length, 0);
});

test("Dashboard cards and their filters count the same SKs", async () => {
  const count = async (role, key, params) => {
    const { metrics } = await readDashboard(role, 1);
    const { jobs, hasNext } = await readDashboard(role, 1, null, false, readTableFilters(params));
    assert.equal(hasNext, false);
    assert.equal(jobs.length, metrics.find((metric) => metric.key === key).value, key);
  };
  await count("kasir", "readyPickup", { bayar: "lunas_bon", status: "selesai" });
  await count("kasir", "needsPaymentAtPickup", { bayar: "belum_lunas", status: "selesai" });
  await count("admin", "readyDesign", { bayar: "disetujui", status: "desain" });
  await count("designer", "awaitingApproval", { bayar: "belum_disetujui" });
  await count("designer", "readyDesign", { bayar: "disetujui" });
});

test("Unknown filter values are ignored", () => {
  assert.equal(filterQuery(readTableFilters({ bayar: "x", status: "toString", jenis: "1 OR 1", dari: "2026-02-30", urut: ["terbaru"], sampai: "" })).size, 0);
});
