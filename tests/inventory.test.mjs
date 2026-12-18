import assert from "node:assert/strict";
import { test } from "node:test";
import { db } from "./shop-db.mjs";

const { readStock, readMovements, changeStock } = await import("../src/lib/inventory.ts");
const { parseStock, stockStatus, stockVariants } = await import("../src/lib/stock-values.ts");
const admin = { id: 1, role: "admin", username: "admin" };
const printer = { id: 2, role: "cetak", username: "operator" };
for (const user of [admin, printer]) {
  await db.run("INSERT INTO users (id, username, password_hash, role, created_at, updated_at) VALUES (?, ?, '', ?, 1, 1)",
    user.id, user.username, user.role);
}

function submit(user, values) {
  const form = new FormData();
  for (const [key, value] of Object.entries(values)) form.set(key, value);
  return changeStock(user, form);
}


const { syncFinishedStock } = await import("../src/lib/stock-completion.ts");
const product = (key) => db.value("SELECT id FROM product_types WHERE catalog_key = ?", key);
const banner = await product("x-banner");
const stamp = await product("stempel");
const roll = await product("roll-banner");
const create = { action: "create", productId: banner, minimum: 2, initial: 4, perUnit: 2 };
const find = async (id, variant = "") => (await readStock()).find((item) => item.productId === id && item.variant === variant);
await db.run("INSERT INTO orders (id, customer_name, created_by, created_at, updated_at) VALUES (1, 'Test', 1, 1, 1)");

async function job(id, type, quantity, values, sheet = id) {
  await db.run(`INSERT INTO jobs (id, order_id, product_type_id, width, height, quantity, production_status,
    designer_username, created_at, updated_at, sheet_id, specifications)
    VALUES (?, 1, ?, 1, 1, ?, 'cetak', 'staff', 1, 1, ?, ?)`, id, type, quantity, sheet, JSON.stringify({ values }));
}

async function transition(ids, status = "selesai", wasFinished = false) {
  await db.transaction(async (tx) => {
    await tx.run("UPDATE jobs SET production_status = ? WHERE id IN (SELECT value FROM json_each(?))", status, JSON.stringify(ids));
    await syncFinishedStock(tx, printer.id, Date.now(), ids.map((id) => ({ id, wasFinished })));
  });
}

test("Stock accepts whole pieces and distinguishes shortages from zero and low stock", () => {
  assert.equal(parseStock("12"), 12);
  for (const input of ["", "1.2", "-1", "3e1", "1,5", "1000000000"]) assert.equal(parseStock(input), null);
  assert.equal(stockStatus(-1, 2), "Minus");
  assert.equal(stockStatus(0, 2), "Habis");
  assert.equal(stockStatus(2, 2), "Menipis");
  assert.equal(stockStatus(3, 2), "Aman");
  assert.ok(stockVariants("stempel").includes("CBQ45"));
  assert.deepEqual(stockVariants("roll-banner"), ["60 × 160", "80 × 200"]);
});

test("Only Admin can configure finished products, restock and reconcile physical counts", async () => {
  const config = { ...create, productId: roll, variant: "60 × 160" };
  for (const role of ["kasir", "cetak", "designer", "pickup"]) {
    assert.ok((await submit({ ...printer, role }, config)).error);
  }
  for (const fields of [{ perUnit: 0 }, { initial: -1 }, { variant: "unknown" }, { productId: -1 }]) {
    assert.ok((await submit(admin, { ...config, ...fields })).error);
  }
  assert.ok((await submit(admin, config)).message);
  assert.ok((await submit(admin, config)).error);
  const item = await find(roll, config.variant);
  const restock = { action: "masuk", id: item.id, revision: item.revision, amount: 5 };
  assert.ok((await submit(printer, restock)).error);
  assert.ok((await submit(admin, { ...restock, action: "keluar" })).error);
  assert.ok((await submit(admin, restock)).message);
  assert.ok((await submit(admin, restock)).error);
  const updated = await find(roll, config.variant);
  assert.equal(updated.balance, 9);
  const count = { ...restock, action: "opname", revision: updated.revision, amount: 7 };
  assert.ok((await submit(admin, count)).error);
  assert.ok((await submit(admin, { ...count, note: "Hitung fisik" })).message);
  assert.equal((await find(roll, config.variant)).balance, 7);
});

test("A grouped SK deducts each line once, prioritizes variants and can go negative", async () => {
  assert.ok((await submit(admin, create)).message);
  assert.ok((await submit(admin, { ...create, variant: "Albatros", perUnit: 3, initial: 10 })).message);
  const ids = ["SK-001", "SK-002", "SK-003"];
  await job(ids[0], banner, 2, { bahan: "Baliho" });
  await job(ids[1], banner, 1, { bahan: "Baliho" }, ids[0]);
  await job(ids[2], banner, 3, { bahan: "Albatros" }, ids[0]);
  await transition(ids);
  await transition(ids);
  await transition(ids, "diambil", true);
  const general = await find(banner);
  assert.equal(general.balance, -2);
  assert.equal((await find(banner, "Albatros")).balance, 1);
  const { entries } = await readMovements(general.id, 1);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].delta, -6);
  assert.equal(entries[0].sheetId, ids[0]);
  assert.equal(entries[0].kind, "keluar");
  assert.ok((await submit(admin, { action: "masuk", id: general.id, revision: general.revision, amount: 2 })).message);
  assert.equal((await find(banner)).balance, 0);
});

test("Untracked jobs stay untouched, failed scans roll back, corrections use the original rate", async () => {
  await job("SK-004", stamp, 2, { kode: "CBQ45" });
  await transition(["SK-004"]);
  const config = { ...create, productId: stamp, variant: "CBQ45", initial: 10 };
  assert.ok((await submit(admin, config)).message);
  await transition(["SK-004"], "diambil", true);
  const item = await find(stamp, config.variant);
  assert.equal(item.balance, 10);
  await job("SK-005", stamp, 3, { kode: "CBQ45" });
  await assert.rejects(db.transaction(async (tx) => {
    await tx.run("UPDATE jobs SET production_status = 'selesai' WHERE id = 'SK-005'");
    await syncFinishedStock(tx, printer.id, Date.now(), [{ id: "SK-005", wasFinished: false }]);
    throw new Error("rollback");
  }), /rollback/);
  assert.equal(await db.value("SELECT production_status FROM jobs WHERE id = 'SK-005'"), "cetak");
  assert.equal((await find(stamp, config.variant)).balance, 10);
  await transition(["SK-005"]);
  const updated = await find(stamp, config.variant);
  assert.equal(updated.balance, 4);
  assert.ok((await submit(admin, { ...config, action: "edit", id: updated.id, revision: updated.revision, perUnit: 4, active: 1 })).message);
  await db.run("UPDATE jobs SET quantity = 4 WHERE id = 'SK-005'");
  await transition(["SK-005"], "selesai", true);
  assert.equal((await find(stamp, config.variant)).balance, 2);
  await transition(["SK-005"], "cetak", true);
  assert.equal((await find(stamp, config.variant)).balance, 10);
  await transition(["SK-005"]);
  assert.equal((await find(stamp, config.variant)).balance, -6);
  await db.run("DELETE FROM jobs WHERE id = 'SK-005'");
  assert.equal((await find(stamp, config.variant)).balance, -6);
  assert.equal((await readMovements(item.id, 1)).entries[0].sheetId, "SK-005");
});

test("Admin order corrections reconcile completed lines without enabling a disabled rule", async () => {
  const { createOrder, readOrder } = await import("../src/lib/orders.ts");
  const { correctOrder } = await import("../src/lib/order-corrections.ts");
  const config = { ...create, productId: roll, variant: "80 × 200" };
  assert.ok((await submit(admin, config)).message);
  const orderId = await createOrder({ ...printer, role: "designer" }, "Test", "", crypto.randomUUID(), [{
    productTypeId: roll, quantity: 2, width: 1, height: 1, unit: "cm", optionId: null, notes: "",
    specifications: { values: { ukuran: config.variant } },
  }]);
  async function correct(quantity, status) {
    const { order, jobs: [line] } = await readOrder(orderId);
    const form = new FormData();
    form.set("customer", order.customerName);
    form.set("revision", order.updatedAt);
    const fields = { revision: line.updatedAt, product: roll, quantity, status, designer: line.designerUsername };
    for (const [key, value] of Object.entries(fields)) form.set(`${line.id}:${key}`, value);
    assert.ok((await correctOrder(admin.id, orderId, form)).changed);
  }
  await correct(2, "selesai");
  const item = await find(roll, config.variant);
  assert.equal(item.balance, 0);
  assert.ok((await submit(admin, { ...config, action: "edit", id: item.id, revision: item.revision })).message);
  await correct(3, "selesai");
  const adjusted = await find(roll, config.variant);
  assert.equal(adjusted.balance, -2);
  assert.equal(adjusted.active, 0);
  await correct(3, "desain");
  assert.equal((await find(roll, config.variant)).balance, 4);
});
