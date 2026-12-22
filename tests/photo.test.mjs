import assert from "node:assert/strict";
import { test } from "node:test";
import { db } from "./shop-db.mjs";

const { quotePhoto, selectableSizes, togglePhotoEdit } = await import("../src/lib/photo.ts");
const { createInvoice, createOrder, readOrder, readInvoice, readOrderProducts } = await import("../src/lib/orders.ts");
const { readPhotoSizes, savePhotoSize } = await import("../src/lib/photo-sizes.ts");
const { canReviseJob, correctInvoicePrices, correctOrder, reviseJob } = await import("../src/lib/order-corrections.ts");
const { finishSheet } = await import("../src/lib/finish-sheet.ts");
const { ownsPhotoJob } = await import("../src/lib/production.ts");
const { readDashboard, readQueueArrivals } = await import("../src/lib/dashboard.ts");
const { ROLE_LABEL, storedRole } = await import("../src/lib/roles.ts");

const foto = { id: 1, username: "studio", role: "photographer" };
const kasir = { id: 2, username: "cashier", role: "kasir" };
const pickup = { id: 3, username: "pickup", role: "pickup" };
for (const user of [foto, kasir, pickup]) {
  const { base, override } = storedRole(user.role);
  await db.run("INSERT INTO users (id, username, password_hash, role, role_override, created_at, updated_at) VALUES (?, ?, '', ?, ?, 1, 1)",
    user.id, user.username, base, override);
}
const productTypeId = await db.value("SELECT id FROM product_types WHERE catalog_key = 'foto'");
const line = (values, quantity = 1, photoPrints) => ({ productTypeId, optionId: null, quantity, notes: "",
  specifications: { values, photoPrints, unitPrice: 1, details: [{ label: "Bogus", value: "Unexpected" }] } });
const pas = (speed, count) => line({ category: "Foto", service: "Pas Foto", speed }, 1, [{ size: "3x4", count: String(count) }]);
const create = (items, user = foto) => createOrder(user, "Studio", "", crypto.randomUUID(), items);

test("Foto has its own services, sizes and per-unit rates", async () => {
  const sizes = await readPhotoSizes();
  assert.equal(ROLE_LABEL.photographer, "Foto");
  const edits = { "Ganti Warna Latar": 5000, Tulisan: 10000, "Ganti Latar": 15000,
    "Gabung (stitch)": 20000, "Jas/Baju": 25000, "Background/Full Latar": 25000, Scan: 5000 };
  for (const [service, price] of Object.entries(edits)) assert.equal(quotePhoto(sizes, { category: "Edit", service }).unitPrice, price);
  assert.equal(quotePhoto(sizes, { category: "Foto", service: "Foto Gaya", people: "5" }).unitPrice, 50000);
  assert.equal(quotePhoto(sizes, { category: "Foto", service: "Foto Group" }).unitPrice, 100000);
  for (const size of ["2x2", "2x3", "3x4", "5x5", "4x6", "6x9 (2R)"]) {
    for (const speed of ["Express", "Reguler"]) {
      assert.equal(quotePhoto(sizes, { category: "Cetak Foto", service: "Pas Foto", size, speed }).unitPrice, speed === "Express" ? 4000 : 3000);
      assert.equal(quotePhoto(sizes, { category: "Foto", service: "Pas Foto", speed }, [{ size, count: "2" }]).unitPrice,
        speed === "Express" ? 45000 : 30000);
    }
  }
  const rates = {
    "Ukuran R": { "3R": 3500, "4R": 4000, "10R": 17000, "10RS": 20000, "12R": 70000,
      "16R": 125000, "16RS": 150000, "20R": 175000, "24R": 250000, "24RS": 300000 },
    Canvas: { "16R": 250000, "20R": 300000, "24R": 500000 },
  };
  for (const [service, prices] of Object.entries(rates)) {
    for (const [size, price] of Object.entries(prices)) assert.equal(quotePhoto(sizes, { category: "Cetak Foto", service, size }).unitPrice, price);
  }
});

test("Foto combines edits and bills the sum once per photo, including the chosen background on the SK", async () => {
  const latar = { category: "Edit", service: "Ganti Warna Latar", backgroundColor: "Biru" };
  const combined = togglePhotoEdit(togglePhotoEdit(latar, "Jas/Baju"), "Tulisan");
  const id = await create([line(combined, 2)]);
  const { order, jobs: [job] } = await readOrder(id, undefined, true);
  assert.equal(job.defaultPrice, 40000);
  assert.deepEqual(job.specifications.values, combined);
  assert.deepEqual(job.specifications.details, [
    { label: "Edit", value: "Ganti Warna Latar + Tulisan + Jas/Baju" },
    { label: "Warna latar", value: "Biru" },
  ]);
  const form = new FormData();
  form.set("orderRevision", order.updatedAt);
  form.set("paymentStatus", "belum_bayar");
  form.set(`standard:${job.id}`, job.defaultPrice);
  await createInvoice(kasir, id, form);
  assert.equal((await readInvoice(id)).invoice.total, 80000);
});

test("Background colors apply only while a Latar edit is selected", () => {
  for (const service of ["Ganti Warna Latar", "Ganti Latar", "Background/Full Latar"]) {
    for (const backgroundColor of ["Merah", "Biru", "Hijau", "Kuning", "Putih"]) {
      const values = { category: "Edit", service, backgroundColor };
      assert.deepEqual(quotePhoto([], values).specifications.values, values);
      const remaining = togglePhotoEdit(togglePhotoEdit(values, "Tulisan"), service);
      assert.deepEqual(remaining, { category: "Edit", service: "Tulisan" });
      assert.deepEqual(quotePhoto([], { ...remaining, backgroundColor }).specifications.values, remaining);
    }
  }
});

test("Foto rejects empty, duplicate or unknown edits and invalid background colors", async () => {
  for (const service of ["", "Tulisan + Tulisan", "Scan + Unknown", "Tulisan + constructor"]) {
    await assert.rejects(create([line({ category: "Edit", service })]), /foto/i);
  }
  for (const backgroundColor of ["Ungu", "constructor", true]) {
    await assert.rejects(create([line({ category: "Edit", service: "Ganti Latar", backgroundColor })]), /foto/i);
  }
});

test("Scan costs Rp5,000 and each Gaya or Group session includes one free 4R regardless of people", async () => {
  const gaya = { category: "Foto", service: "Foto Gaya", people: "5" };
  const group = { category: "Foto", service: "Foto Group" };
  const id = await create([line({ category: "Edit", service: "Scan" }, 2), line(gaya, 2), line(group),
    line({ ...gaya, copies4R: "3" }), line({ ...group, copies4R: "2" }, 2),
    line({ category: "Cetak Foto", service: "Ukuran R", size: "4R" })]);
  const { order, jobs } = await readOrder(id, undefined, true);
  assert.deepEqual(jobs.map((job) => job.defaultPrice), [5000, 50000, 100000, 58000, 104000, 4000]);
  for (const job of jobs.slice(1, 3)) {
    assert.equal(job.specifications.values.copies4R, "1");
    assert.deepEqual(job.specifications.details.at(-1), { label: "Cetakan per sesi", value: "1 lembar 4R gratis" });
  }
  assert.equal(jobs[3].specifications.details.at(-1).value, "3 lembar 4R (1 gratis + 2 tambahan)");
  const form = new FormData();
  form.set("orderRevision", order.updatedAt);
  form.set("paymentStatus", "belum_bayar");
  for (const job of jobs) form.set(`standard:${job.id}`, job.defaultPrice);
  await createInvoice(kasir, id, form);
  assert.equal((await readInvoice(id)).invoice.total, 480000);
});

test("Gaya and Group charge additional R sizes per session alongside the included 4R", async () => {
  const prints = [{ size: "3R", count: "2" }, { size: "10R", count: "1" }];
  const id = await create([
    line({ category: "Foto", service: "Foto Gaya", people: "5", copies4R: "3" }, 2, prints),
    line({ category: "Foto", service: "Foto Group" }, 3, [{ size: "16R", count: "1" }]),
  ]);
  const { order, jobs } = await readOrder(id, undefined, true);
  assert.deepEqual(jobs.map((job) => [job.quantity, job.defaultPrice]), [[2, 82000], [3, 225000]]);
  assert.deepEqual(jobs[0].specifications.photoPrints, prints);
  assert.deepEqual(jobs[0].specifications.details.at(-1), { label: "Ukuran tambahan per sesi", value: "3R × 2, 10R × 1" });
  assert.equal(jobs[1].specifications.values.copies4R, "1");
  const form = new FormData();
  form.set("orderRevision", order.updatedAt);
  form.set("paymentStatus", "belum_bayar");
  for (const job of jobs) form.set(`standard:${job.id}`, job.defaultPrice);
  await createInvoice(kasir, id, form);
  assert.equal((await readInvoice(id)).invoice.total, 839000);

  const retired = (await readPhotoSizes()).map((size) => ({ ...size, active: 0 }));
  assert.deepEqual(selectableSizes(retired, jobs[1].specifications).map(({ service, name }) => [service, name]),
    [["Ukuran R", "16R"]]);
});

test("Extra session sizes reject duplicate, invalid and separately counted 4R prints", async () => {
  const row = { size: "3R", count: "1" };
  for (const prints of [[row, row], [{ ...row, size: "4R" }], [{ ...row, size: "3x4" }],
    [{ ...row, count: "0" }], [{ ...row, count: "1.5" }], [{ ...row, count: "9007199254740991" }]]) {
    await assert.rejects(create([line({ category: "Foto", service: "Foto Group" }, 1, prints)]), /foto/i);
  }
});

test("Only paid 4R extras depend on the regular 4R catalog rate", async () => {
  const group = { category: "Foto", service: "Foto Group" };
  const sizes = [{ service: "Canvas", name: "4R", unitPrice: 50000 }];
  assert.equal(quotePhoto(sizes, group).unitPrice, 100000);
  assert.equal(quotePhoto(sizes, { ...group, copies4R: "2" }), null);
  sizes.push({ service: "Ukuran R", name: "4R", unitPrice: 5500 });
  assert.equal(quotePhoto(sizes, { ...group, copies4R: "3" }).unitPrice, 111000);
  for (const copies4R of ["0", "-2", "1.5", "", true, "9999999999999999"]) {
    await assert.rejects(create([line({ ...group, copies4R })]), /foto/i);
  }
});

function sizeForm(name, price, active = true) {
  const form = new FormData();
  form.set("name", name);
  if (price != null) form.set("unitPrice", price);
  if (active) form.set("active", "on");
  return form;
}

test("Admin sizes have independent rates per service and inactive sizes remain usable on existing SKs", async () => {
  const add = (service, name, price) => savePhotoSize(service, null, sizeForm(name, price));
  for (const [service, name, price] of [["Other", "5R", 50], ["Canvas", "  ", 50], ["Ukuran R", "5R", null],
    ["Ukuran R", "5R", -1], ["Ukuran R", "5R", "1.5"], ["Ukuran R", "4r", 100], ["Pas Foto", "3 × 4", null]]) {
    assert.ok((await add(service, name, price)).error);
  }
  assert.ok((await add("Ukuran R", " 5 r ", "7,500")).message);
  assert.ok((await add("Ukuran R", "5R", 12000)).error);
  assert.ok((await add("Canvas", "5R", 25000)).message);
  const catalog = async () => (await readOrderProducts(foto.role))[0].photoSizes.filter((size) => size.service === "Ukuran R");
  const sizes = await catalog();
  assert.deepEqual(sizes.slice(0, 4).map((size) => size.name), ["3R", "4R", "5R", "10R"]);
  const sizeId = sizes[2].id;
  const item = (service) => line({ category: "Cetak Foto", service, size: "5R" }, 2);
  const id = await create([item("Ukuran R"), item("Canvas")]);
  const { order, jobs } = await readOrder(id, undefined, true);
  assert.deepEqual(jobs.map((job) => job.defaultPrice), [7500, 25000]);
  const invoice = new FormData();
  invoice.set("orderRevision", order.updatedAt);
  invoice.set("paymentStatus", "belum_bayar");
  for (const job of jobs) invoice.set(`standard:${job.id}`, job.defaultPrice);
  assert.ok((await savePhotoSize("Ukuran R", sizeId, sizeForm("5R", 8000, false))).message);
  assert.ok(!(await catalog()).some((size) => size.name === "5R"));
  await assert.rejects(create([item("Ukuran R")]), /foto/i);
  await assert.rejects(createInvoice(kasir, id, invoice), /sudah berubah/);
  invoice.set(`standard:${jobs[0].id}`, 8000);
  await createInvoice(kasir, id, invoice);
  await savePhotoSize("Ukuran R", sizeId, sizeForm("5R", 9000));
  assert.equal((await catalog()).find((size) => size.name === "5R").unitPrice, 9000);
  assert.equal((await readInvoice(id)).invoice.total, 66000);
});

test("New Pas Foto sizes share the usual rates and included prints", async () => {
  assert.ok((await savePhotoSize("Pas Foto", null, sizeForm("4x5", 1))).message);
  const id = await create([
    line({ category: "Foto", service: "Pas Foto", speed: "Reguler" }, 1, [{ size: "4x5", count: "5" }]),
    line({ category: "Cetak Foto", service: "Pas Foto", speed: "Express", size: "4x5" }),
  ]);
  assert.deepEqual((await readOrder(id, undefined, true)).jobs.map((job) => job.defaultPrice), [39000, 4000]);
});

test("Each Pas Foto session includes two prints across all sizes and the cashier charges extras only once", async () => {
  const mixed = line({ category: "Foto", service: "Pas Foto", speed: "Express" }, 1,
    [{ size: "2x3", count: "2" }, { size: "4x6", count: "3" }]);
  const id = await create([pas("Express", 2), pas("Reguler", 2), mixed, pas("Reguler", 5),
    line({ category: "Edit", service: "Tulisan" }, 3), line({ category: "Cetak Foto", service: "Canvas", size: "16R" }, 2)]);
  const { order, jobs } = await readOrder(id, undefined, true);
  assert.equal(new Set(jobs.map((job) => job.sheetId)).size, 1);
  assert.ok(jobs.every((job) => job.productionStatus === "foto" && !job.hasDimensions));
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

test("Cetak Foto keeps per-size quantities and charges the correct rates on one SK and nota", async () => {
  const pasPrints = [{ size: "2x3", count: "2" }, { size: "4x6", count: "3" }];
  const id = await create([
    line({ category: "Cetak Foto", service: "Pas Foto", speed: "Express" }, 5, pasPrints),
    line({ category: "Cetak Foto", service: "Pas Foto", speed: "Reguler" }, 5, pasPrints),
    line({ category: "Cetak Foto", service: "Ukuran R" }, 5, [{ size: "3R", count: "2" }, { size: "4R", count: "3" }]),
    line({ category: "Cetak Foto", service: "Canvas" }, 3, [{ size: "16R", count: "1" }, { size: "20R", count: "2" }]),
  ]);
  const { order, jobs } = await readOrder(id, undefined, true);
  assert.deepEqual(jobs.map((job) => job.defaultPrice), [4000, 3000, 19000, 850000]);
  assert.deepEqual(await db.values("SELECT quantity FROM work_sheets WHERE order_id = ?", id), [18]);
  assert.deepEqual(jobs[0].specifications.photoPrints, pasPrints);
  assert.equal(jobs[2].specifications.details.at(-1).value, "3R × 2, 4R × 3");
  const form = new FormData();
  form.set("orderRevision", order.updatedAt);
  form.set("paymentStatus", "belum_bayar");
  for (const job of jobs) form.set(`standard:${job.id}`, job.defaultPrice);
  const saved = await createInvoice(kasir, id, form);
  assert.equal((await readInvoice(id)).invoice.total, 904000);
  form.set("orderRevision", saved.revision);
  form.set("invoiceId", saved.id);
  form.set("revision", saved.revision);
  for (const job of jobs) {
    form.delete(`standard:${job.id}`);
    form.set(`price:${job.id}`, job.defaultPrice);
  }
  form.set(`price:${jobs[2].id}`, 18000);
  await correctInvoicePrices(kasir.id, id, form);
  assert.equal((await readInvoice(id)).invoice.total, 903000);
});

test("Cetak Foto rejects repeated, unavailable, incomplete and inconsistent size rows", async () => {
  const values = { category: "Cetak Foto", service: "Ukuran R" };
  const first = { size: "3R", count: "1" };
  const second = { size: "4R", count: "1" };
  for (const item of [
    line(values, 2, [first, first]),
    line(values, 2, [first, { size: "2x3", count: "1" }]),
    line(values, 2, [first, { size: "", count: "1" }]),
    line(values, 1, [first, { ...second, count: "0" }]),
    line(values, 2, [first, { ...second, count: "1.5" }]),
    line(values, 1, [first, second]),
    line({ ...values, size: "3R" }, 2, [first, second]),
  ]) await assert.rejects(create([item]), /foto/i);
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
  assert.equal(edited.productionStatus, "foto");
  assert.equal(edited.defaultPrice, 25000);
  assert.equal(edited.quantity, 2);
  assert.equal(edited.specifications.photoPrints, undefined);
  assert.equal(edited.specifications.values.speed, undefined);
});

test("Foto needs a nota to finish printing and only a subsequent Pick-Up scan releases the grouped SK", async () => {
  const before = await readDashboard("cetak", 1);
  const id = await create([pas("Express", 5), line({ category: "Cetak Foto", service: "Ukuran R", size: "4R" }, 3)]);
  const { order, jobs } = await readOrder(id);
  const { sheetId, updatedAt } = jobs[0];
  const queued = async (role, owner = null, started = false) =>
    (await readDashboard(role, 1, owner, started)).jobs.filter((job) => job.orderId === id);
  assert.equal((await queued("photographer", foto.id))[0].productionStatus, "foto");
  assert.equal((await queued("photographer", 99)).length, 0);
  assert.equal((await queued("kasir")).length, 1);
  assert.equal((await queued("cetak")).length, 0);
  assert.equal((await queued("cetak", null, true)).length, 0);
  assert.equal((await readQueueArrivals("cetak", "printer", before.cursor)).count, 0);
  assert.equal((await readQueueArrivals("kasir", "cashier", before.cursor)).count, 1);
  assert.equal(await ownsPhotoJob(db, sheetId, foto.id), true);
  assert.equal(await ownsPhotoJob(db, sheetId, 99), false);
  await assert.rejects(finishSheet(foto, sheetId, updatedAt), /belum membuat nota/);
  await assert.rejects(finishSheet(pickup, sheetId), /belum membuat nota/);
  const form = new FormData();
  form.set("orderRevision", order.updatedAt);
  form.set("paymentStatus", "belum_bayar");
  jobs.forEach((job) => form.set(`price:${job.id}`, 10000));
  await createInvoice(kasir, id, form);
  await assert.rejects(finishSheet(pickup, sheetId), /belum menandai/);
  assert.equal((await queued("cetak")).length, 0);
  assert.equal((await queued("kasir")).length, 0);
  await assert.rejects(finishSheet({ ...foto, id: 99 }, sheetId, updatedAt), /tidak ditemukan/);
  await assert.rejects(finishSheet(kasir, sheetId, updatedAt), /tidak ditemukan/);
  await assert.rejects(finishSheet(foto, sheetId, updatedAt - 1), /berubah/);
  await db.run("INSERT INTO stock_items (product_type_id, per_unit, minimum) VALUES (?, 1, 0)", productTypeId);
  const { cursor } = await readDashboard("kasir", 1);
  await finishSheet(foto, sheetId, updatedAt);
  const printed = await readOrder(id);
  assert.ok(printed.jobs.every((job) => job.productionStatus === "selesai_cetak" && !canReviseJob(foto, foto.id, job)));
  assert.equal((await queued("photographer", foto.id))[0].productionStatus, "selesai_cetak");
  assert.equal((await queued("kasir")).length, 0);
  assert.equal((await queued("cetak")).length, 0);
  assert.equal((await readQueueArrivals("kasir", "cashier", cursor)).completed, 0);
  assert.equal(await db.value("SELECT COUNT(*) FROM stock_movements WHERE sheet_id = ?", sheetId), 0);
  await assert.rejects(finishSheet(foto, sheetId, printed.jobs[0].updatedAt), /berubah/);
  await finishSheet(pickup, sheetId);
  const saved = await readOrder(id);
  assert.ok(saved.jobs.every((job, i) => job.productionStatus === "selesai" && job.printedBy === foto.username &&
    job.printedAt && job.printedAt === printed.jobs[i].printedAt));
  assert.equal(saved.order.paymentStatus, "belum_bayar");
  assert.equal((await queued("kasir"))[0].productionStatus, "selesai");
  assert.equal((await readQueueArrivals("kasir", "cashier", cursor)).completed, 1);
  assert.equal((await readQueueArrivals("cetak", "printer", cursor)).completed, 0);
  assert.deepEqual((await readDashboard("cetak", 1)).metrics, before.metrics);
  await assert.rejects(finishSheet(foto, sheetId, updatedAt), /sudah selesai/);
  await assert.rejects(finishSheet(pickup, sheetId), /sudah selesai/);
  assert.deepEqual(await db.values("SELECT delta FROM stock_movements WHERE sheet_id = ?", sheetId), [-4]);
  assert.equal(await db.value("SELECT COUNT(*) FROM history WHERE order_id = ? AND from_value = 'foto' AND to_value = 'selesai_cetak' AND actor_id = ?", id, foto.id), 2);
  assert.equal(await db.value("SELECT COUNT(*) FROM history WHERE order_id = ? AND from_value = 'selesai_cetak' AND to_value = 'selesai' AND actor_id = ?", id, pickup.id), 2);
});

test("Manual corrections cannot skip Foto printing or the Pick-Up scan", async () => {
  const id = await create([pas("Reguler", 2)]);
  const { order, jobs: [job] } = await readOrder(id);
  const form = new FormData();
  form.set("customer", order.customerName);
  form.set("revision", order.updatedAt);
  const fields = { revision: job.updatedAt, product: productTypeId, quantity: job.quantity, designer: foto.username };
  for (const [key, value] of Object.entries(fields)) form.set(`${job.id}:${key}`, value);
  for (const status of ["selesai_cetak", "selesai", "diambil"]) {
    form.set(`${job.id}:status`, status);
    await assert.rejects(correctOrder(kasir.id, id, form), /Ruang foto|Pick-Up/);
  }
  assert.equal((await readOrder(id)).jobs[0].productionStatus, "foto");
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
