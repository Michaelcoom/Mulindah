import assert from "node:assert/strict";
import { test } from "node:test";
import { db } from "./shop-db.mjs";

const { quotePhoto } = await import("../src/lib/photo.ts");
const { createInvoice, createOrder, readOrder, readInvoice } = await import("../src/lib/orders.ts");
const { reviseJob } = await import("../src/lib/order-corrections.ts");
const { ROLE_LABEL, storedRole } = await import("../src/lib/roles.ts");

const foto = { id: 1, username: "studio", role: "photographer" };
const kasir = { id: 2, username: "cashier", role: "kasir" };
for (const user of [foto, kasir]) {
  const { base, override } = storedRole(user.role);
  await db.run("INSERT INTO users (id, username, password_hash, role, role_override, created_at, updated_at) VALUES (?, ?, '', ?, ?, 1, 1)",
    user.id, user.username, base, override);
}
const productTypeId = await db.value("SELECT id FROM product_types WHERE catalog_key = 'foto'");
const line = (values, quantity = 1, photoPrints) => ({ productTypeId, optionId: null, quantity, notes: "",
  specifications: { values, photoPrints, unitPrice: 1, details: [{ label: "Bogus", value: "Unexpected" }] } });
const pas = (speed, count) => line({ category: "Foto", service: "Pas Foto", speed }, 1, [{ size: "3x4", count: String(count) }]);
const create = (items, user = foto) => createOrder(user, "Studio", "", crypto.randomUUID(), items);

test("Foto has its own services, sizes and per-unit rates", () => {
  assert.equal(ROLE_LABEL.photographer, "Foto");
  const edits = { "Ganti Warna Latar": 5000, Tulisan: 10000, "Ganti Latar": 15000,
    "Gabung (stitch)": 20000, "Jas/Baju": 25000, "Background/Full Latar": 25000 };
  for (const [service, price] of Object.entries(edits)) assert.equal(quotePhoto({ category: "Edit", service }).unitPrice, price);
  assert.equal(quotePhoto({ category: "Foto", service: "Foto Gaya", people: "5" }).unitPrice, 50000);
  assert.equal(quotePhoto({ category: "Foto", service: "Foto Group" }).unitPrice, 100000);
  for (const size of ["2x2", "2x3", "3x4", "5x5", "4x6", "6x9 (2R)"]) {
    for (const speed of ["Express", "Reguler"]) {
      assert.equal(quotePhoto({ category: "Cetak Foto", service: "Pas Foto", size, speed }).unitPrice, speed === "Express" ? 4000 : 3000);
      assert.equal(quotePhoto({ category: "Foto", service: "Pas Foto", speed }, [{ size, count: "2" }]).unitPrice,
        speed === "Express" ? 45000 : 30000);
    }
  }
  const rates = {
    "Ukuran R": { "3R": 3500, "4R": 4000, "10R": 17000, "10RS": 20000, "12R": 70000,
      "16R": 125000, "16RS": 150000, "20R": 175000, "24R": 250000, "24RS": 300000 },
    Canvas: { "16R": 250000, "20R": 300000, "24R": 500000 },
  };
  for (const [service, sizes] of Object.entries(rates)) {
    for (const [size, price] of Object.entries(sizes)) assert.equal(quotePhoto({ category: "Cetak Foto", service, size }).unitPrice, price);
  }
});

test("Each Pas Foto session includes two prints across all sizes and the cashier charges extras only once", async () => {
  const mixed = line({ category: "Foto", service: "Pas Foto", speed: "Express" }, 1,
    [{ size: "2x3", count: "2" }, { size: "4x6", count: "3" }]);
  const id = await create([pas("Express", 2), pas("Reguler", 2), mixed, pas("Reguler", 5),
    line({ category: "Edit", service: "Tulisan" }, 3), line({ category: "Cetak Foto", service: "Canvas", size: "16R" }, 2)]);
  const { order, jobs } = await readOrder(id, undefined, true);
  assert.equal(new Set(jobs.map((job) => job.sheetId)).size, 1);
  assert.ok(jobs.every((job) => job.productionStatus === "cetak" && !job.hasDimensions));
  assert.deepEqual(jobs.map((job) => job.defaultPrice), [45000, 30000, 57000, 39000, 10000, 250000]);
  assert.deepEqual(jobs[2].specifications.photoPrints, mixed.specifications.photoPrints);
  assert.match(JSON.stringify(jobs[2].specifications.details), /5 lembar \(2 gratis \+ 3 tambahan\)/);
  assert.ok(!JSON.stringify(jobs).includes("Bogus"));
  const form = new FormData();
  form.set("orderRevision", order.updatedAt);
  form.set("paymentStatus", "belum_bayar");
  jobs.forEach((job) => form.set(`standard:${job.id}`, job.defaultPrice));
  form.set(`standard:${jobs[2].id}`, 45000);
  await assert.rejects(createInvoice(kasir, id, form), /sudah berubah/);
  form.set(`standard:${jobs[2].id}`, 57000);
  await createInvoice(kasir, id, form);
  const { invoice, prices } = await readInvoice(id);
  assert.equal(invoice.total, 701000);
  assert.equal(prices.get(jobs[4].id), 10000);
  assert.equal(prices.get(jobs[2].id), 57000);
});

test("Revising Pas Foto recalculates the price and clears stale print details", async () => {
  const id = await create([pas("Reguler", 2)]);
  async function revise(item) {
    const { order, jobs: [job] } = await readOrder(id);
    const form = new FormData();
    form.set("revision", order.updatedAt);
    form.set("customer", order.customerName);
    form.set(`${job.id}:product`, productTypeId);
    form.set(`${job.id}:revision`, job.updatedAt);
    form.set(`${job.id}:quantity`, item.quantity);
    form.set(`${job.id}:specifications`, JSON.stringify(item.specifications));
    await reviseJob(foto, id, job.id, form);
    return (await readOrder(id, undefined, true)).jobs[0];
  }
  assert.equal((await revise(pas("Express", 5))).defaultPrice, 57000);
  const edited = await revise(line({ category: "Edit", service: "Jas/Baju", speed: "Express" }, 2, [{ size: "3x4", count: "4" }]));
  assert.equal(edited.defaultPrice, 25000);
  assert.equal(edited.quantity, 2);
  assert.equal(edited.specifications.photoPrints, undefined);
  assert.equal(edited.specifications.values.speed, undefined);
});

test("Invalid sizes, quantities, group sizes and unauthorized orders are rejected on the server", async () => {
  for (const item of [
    line({}), pas("Reguler", 0), pas("Express", 1.5), pas("Unknown", 2), { ...pas("Reguler", 2), quantity: 2 },
    line({ category: "Edit", service: "constructor" }),
    line({ category: "Foto", service: "Foto Gaya", people: "6" }),
    line({ category: "Foto", service: "Pas Foto", speed: "Express" }, 1, [{ size: "3R", count: "2" }]),
    line({ category: "Cetak Foto", service: "Canvas", size: "4R" }),
    line({ category: "Cetak Foto", service: "Pas Foto", speed: "Reguler", size: "16R" }),
  ]) await assert.rejects(create([item]), /foto/i);
  await assert.rejects(create([pas("Reguler", 2)], { ...foto, role: "designer" }), /akun/);
});

test("An older Foto SK keeps its manual dimensions and catalog pricing after revision", async () => {
  const id = await create([pas("Reguler", 2)]);
  await db.run(`UPDATE jobs SET has_dimensions = 1, width = 10, height = 15, specifications = '{"values":{},"details":[]}'
    WHERE order_id = ?`, id);
  await db.run("UPDATE product_types SET unit_price = 3500 WHERE id = ?", productTypeId);
  try {
    const { order, jobs: [job] } = await readOrder(id, undefined, true);
    assert.equal(job.defaultPrice, 3500);
    const form = new FormData();
    form.set("revision", order.updatedAt);
    form.set("customer", order.customerName);
    for (const [name, value] of Object.entries({ revision: job.updatedAt, product: productTypeId, width: 12, height: 15, unit: "cm", quantity: 3 })) {
      form.set(`${job.id}:${name}`, value);
    }
    await reviseJob(foto, id, job.id, form);
    const [updated] = (await readOrder(id, undefined, true)).jobs;
    assert.deepEqual([updated.hasDimensions, updated.width, updated.height, updated.quantity, updated.defaultPrice], [1, 12, 15, 3, 3500]);
    const modern = await create([pas("Reguler", 2)]);
    assert.equal((await readOrder(modern, undefined, true)).jobs[0].defaultPrice, 30000);
  } finally {
    await db.run("UPDATE product_types SET unit_price = NULL WHERE id = ?", productTypeId);
  }
});
