import { test } from "node:test";
import assert from "node:assert/strict";
import { db } from "./shop-db.mjs";

const { readCatalogSettings, writeCategory, writeChoices, writeField, writeRate, writePrintRate } = await import("../src/lib/catalog-admin.ts");
const { jobSpecificationRows } = await import("../src/lib/job-specification-rows.ts");
const { invoiceQuantity } = await import("../src/lib/photo.ts");
const { withPriceLists } = await import("../src/lib/price-list.ts");
const { missingInputs, quoteItem } = await import("../src/lib/item-price.ts");
const { lineTotal } = await import("../src/lib/order-values.ts");
const { reviseJob, correctInvoicePrices, correctOrder } = await import("../src/lib/order-corrections.ts");
const { productConfig, choiceOptions, fieldVisible } = await import("../src/lib/catalog.ts");
const { createOrder, readOrder, readOrderProducts, createInvoice, readInvoice } = await import("../src/lib/orders.ts");

const designer = { id: 1, username: "staff", role: "designer" };
const cashier = { id: 2, username: "kasir", role: "kasir" };
for (const { id, username, role } of [designer, cashier]) {
  await db.run("INSERT INTO users (id, username, password_hash, role, created_at, updated_at) VALUES (?, ?, '', ?, 1, 1)", id, username, role);
}
const { products, rates } = await readCatalogSettings();
const byKey = new Map(products.map((p) => [p.catalogKey, p.id]));

function form(data) {
  const body = new FormData();
  for (const [key, value] of Object.entries(data)) body.set(key, value);
  return body;
}

function item(key, values = {}, quantity = 1) {
  return { productTypeId: byKey.get(key) ?? key, optionId: null, quantity, notes: "", specifications: { values } };
}

async function order(...items) {
  const id = await createOrder(designer, "Contoh", "", crypto.randomUUID(), items);
  const result = await readOrder(id, undefined, true);
  // The price a Designer sees while typing must match the nota on every SK in this file.
  const listed = await withPriceLists(await readOrderProducts("designer"));
  result.jobs.forEach((job, index) => {
    const { productTypeId, width = "", height = "", unit = "", quantity, specifications } = items[index];
    const quote = quoteItem(listed.find((p) => p.id === productTypeId),
      { optionId: "", width: String(width), height: String(height), unit, quantity: String(quantity), values: specifications.values });
    assert.equal(quote?.unitPrice ?? null, job.defaultPrice, `${job.product} ${JSON.stringify(specifications.values)}`);
    if (quote) assert.equal(quote.total, lineTotal(job.defaultPrice, invoiceQuantity(job)));
  });
  return result;
}

function print(key, width, height, values = {}, quantity = 1, unit = "cm") {
  return { ...item(key, values, quantity), width, height, unit };
}

function standardInvoice({ order, jobs }) {
  const body = form({ orderRevision: order.updatedAt, paymentStatus: "belum_bayar" });
  for (const job of jobs) body.set("standard:" + job.id, job.defaultPrice);
  return body;
}

test("Sheet2 fixed prices and the Konter checkbox stay separate from design routing and customer details", async () => {
  const banners = (konter) => [
    item("x-banner", { bahan: "Albatros", konter }), item("x-banner", { bahan: "Baliho", konter }),
    item("roll-banner", { ukuran: "60 × 160", konter }), item("roll-banner", { ukuran: "80 × 200", konter }),
  ];
  const { jobs } = await order(...banners(false), ...banners(true), item("bordir-papan-nama", {}, 4));
  assert.deepEqual(jobs.map((j) => j.defaultPrice), [200000, 125000, 375000, 700000, 175000, 110000, 335000, 700000, 15000]);
  assert.equal(jobs[8].product, "Papan Nama Bordir");
  assert.deepEqual(jobs[8].specifications.details, []);
  for (const job of jobs.slice(0, 8)) {
    assert.equal(job.productionStatus, "desain");
    assert.equal(jobSpecificationRows(job).find((row) => row.label === "Konter").value, job.specifications.values.konter ? "Ya" : "Tidak");
    assert.doesNotMatch(JSON.stringify(job.specifications.details), /konter/i);
  }
});

test("Baliho selects the smallest roll and rounds length upwards in 10 cm steps across metric units", async () => {
  const design = { "status-desain": "Desain Jadi" };
  const { jobs } = await order(
    print("baliho", 120, 328, design), print("baliho", 1.2, 3.28, { ...design, konter: true }, 2, "m"),
    print("baliho", 1000, 1100, design, 1, "mm"), print("baliho", 1.5, 1.1, design, 1, "m"),
    print("baliho", 151, 110.1, design), print("baliho", 300, 100, design),
    print("baliho", 300.01, 100, design), print("baliho", 90, 100, design, 1, "unknown"));
  assert.deepEqual(jobs.map((j) => j.defaultPrice), [198000, 173250, 44000, 90000, 96000, 120000, 124000, null]);
  assert.equal(jobs[1].productionStatus, "kasir");
  assert.equal(jobSpecificationRows(jobs[0]).find((r) => r.label === "Lebar bahan").value, "L150");
  assert.equal(jobs[0].height, 328);
});

test("Baliho puts the shorter side across the roll whichever way the size was entered", async () => {
  const { jobs } = await order(print("baliho", 200, 60, { "status-desain": "Desain" }), print("baliho", 60, 200, { "status-desain": "Desain" }), print("baliho", 301, 301, { "status-desain": "Desain" }));
  assert.deepEqual(jobs.map((j) => j.defaultPrice), [80000, 80000, null]);
  assert.equal(jobSpecificationRows(jobs[0]).find((r) => r.label === "Lebar bahan").value, "L100");
  assert.equal(jobs[0].width, 200);

  const sizes = [[140, 100], [250, 200], [300, 100], [400, 200]];
  const both = await order(...sizes.flatMap(([a, b]) => [[a, b], [b, a]]).map(([w, h]) => print("baliho", w, h, { "status-desain": "Desain" })));
  assert.deepEqual(both.jobs.map((j) => j.defaultPrice), [56000, 56000, 200000, 200000, 120000, 120000, 320000, 320000]);
  assert.deepEqual(both.jobs.map((j) => jobSpecificationRows(j).find((r) => r.label === "Lebar bahan").value),
    ["L100", "L100", "L200", "L200", "L100", "L100", "L200", "L200"]);
});

test("The SK form names the inputs a price still needs and reports complete items without a rate", async () => {
  const listed = await withPriceLists(await readOrderProducts("designer"));
  const missing = (key, values = {}, rest = {}) => missingInputs(listed.find((p) => p.catalogKey === key),
    { optionId: "", width: "", height: "", unit: "cm", quantity: "1", values, ...rest });
  assert.deepEqual(missing("baliho", {}, { quantity: "" }), ["Status desain", "Ukuran", "Jumlah"]);
  assert.deepEqual(missing("kalender-dinding"), ["Jumlah lembar"]);
  assert.deepEqual(missing("mockup", { dasar: "Sterofoam", lapisan: "Sticker" }), ["Ukuran"]);
  assert.deepEqual(missing("mockup", { dasar: "Alvaboard", lapisan: "Sticker" }), []);
  assert.deepEqual(missing("stempel", { bentuk: "Bulat", kode: "CBQ45" }), ["Warna"]);
  assert.deepEqual(missing("papan-nama", { finishing: "Emas", pengait: "Paku" }), []);
  assert.deepEqual(missing("nota", { "warna-cetak": "Warna", ply: "1 ply", ukuran: "F4/8" }), ["Jumlah"]);
  assert.deepEqual(missing("one-way", { lokasi: "Indoor", konter: true }, { width: "60", height: "100" }), []);
});

test("Perforasi and Penomoran each add Rp5.000 to every Nota book", async () => {
  const nota = (perforasi, nomor) => item("nota", { "warna-cetak": "Hitam Putih", ply: "1 ply", ukuran: "F4/4", perforasi, nomor }, 4);
  const result = await order(nota(false, false), nota(true, false), nota(false, true), nota(true, true));
  assert.deepEqual(result.jobs.map((j) => j.defaultPrice), [20000, 25000, 25000, 30000]);
  await createInvoice(cashier, result.order.id, standardInvoice(result));
  assert.equal((await readInvoice(result.order.id)).invoice.total, 400000);
});

test("Lines and nota totals round to whole thousands without making a small charge free", async () => {
  assert.deepEqual([0, 400, 1499, 1500, 38500].map((n) => lineTotal(n, 1)), [0, 1000, 1000, 2000, 39000]);
  const result = await order(print("baliho", 50, 110, { "status-desain": "Desain", konter: true }), item("fotocopy", { sisi: "1 Sisi" }, 3));
  const body = standardInvoice(result);
  body.set("discount", "400");
  await createInvoice(cashier, result.order.id, body);
  const { invoice, prices } = await readInvoice(result.order.id);
  assert.deepEqual([...prices.values()], [38500, 500]);
  assert.deepEqual([invoice.total, invoice.discount, invoice.rounded], [41000, 0, 1]);
});

test("Older exact notas stay settled through unrelated edits and round only when repriced", async () => {
  const result = await order(print("baliho", 50, 110, { "status-desain": "Desain", konter: true }));
  const id = result.order.id;
  const body = standardInvoice(result);
  body.set("paymentStatus", "dibayar");
  body.set("paymentMethod", "tunai");
  const { id: invoiceId } = await createInvoice(cashier, id, body);
  await db.run("UPDATE invoices SET rounded = 0, total_amount = 38500, paid_amount = 38500 WHERE id = ?", invoiceId);

  async function correct(customer, price) {
    const { order: current, jobs: [job] } = await readOrder(id);
    const { invoice } = await readInvoice(id);
    const edit = form({ revision: current.updatedAt, invoiceRevision: invoice.updatedAt, customer, paid: invoice.paid, method: "tunai" });
    for (const [key, value] of Object.entries({ revision: job.updatedAt, product: job.productTypeId, width: job.width, height: job.height,
      unit: job.unit, quantity: 1, status: job.productionStatus, designer: job.designerUsername, price })) edit.set(`${job.id}:${key}`, value);
    await correctOrder(cashier.id, id, edit);
    return (await readInvoice(id)).invoice;
  }
  const renamed = await correct("Nama Baru", 38500);
  assert.deepEqual([renamed.total, renamed.paymentStatus, renamed.rounded], [38500, "dibayar", 0]);

  const untouched = form({ invoiceId, revision: renamed.updatedAt, orderRevision: (await readOrder(id)).order.updatedAt, discount: 0, intent: "print" });
  untouched.set("price:" + result.jobs[0].id, 38500);
  await correctInvoicePrices(cashier.id, id, untouched);
  assert.equal((await readInvoice(id)).invoice.total, 38500);

  const repriced = await correct("Nama Baru", 40400);
  assert.deepEqual([repriced.total, repriced.paid, repriced.paymentStatus, repriced.rounded], [40000, 38500, "dp", 1]);
});

test("Cutting Stiker Oracal is priced by the area of one piece and the line quantity", async () => {
  const sizes = [[10, 19.9], [10, 20], [10, 49.9], [10, 50], [20, 99.9], [20, 100], [50, 99.9], [50, 100]];
  const { jobs } = await order(...sizes.flatMap(([w, h]) => [5, 6].map((quantity) => print("oracal", w, h, {}, quantity))),
    print("oracal", 0.1, 0.2, {}, 1, "m"), print("oracal", 200, 100, {}, 1, "mm"));
  assert.deepEqual(jobs.map((j) => j.defaultPrice), [
    59700, 49750, 50000, 30000, 124750, 74850, 50000, 37500,
    199800, 149850, 150000, 100000, 374625, 249750, 250000, 250000, 50000, 50000]);
});

test("Albatros, One Way and Backlite use per-metre roll rates and keep oversize work manual", async () => {
  const indoor = { lokasi: "Indoor" }, outdoor = { lokasi: "Outdoor" };
  await assert.rejects(order(print("one-way", 100, 100, { lokasi: "Lainnya" })), /lokasi/);
  const { jobs } = await order(
    print("albatros", 60, 101), print("albatros", 61, 101), print("albatros", 60, 101, { konter: true }),
    print("albatros", 120, 101, { konter: true }), print("albatros", 121, 101),
    print("one-way", 100, 115, indoor), print("one-way", 100, 115, outdoor),
    print("one-way", 101, 115, indoor), print("one-way", 150, 115, outdoor), print("one-way", 151, 100, indoor),
    print("backlite", 100, 125), print("backlite", 101, 125), print("backlite", 201, 100));
  assert.deepEqual(jobs.map((j) => j.defaultPrice), [137500, 275000, 110000, 220000, null,
    210000, 168000, 300000, 300000, 280000, 195000, 357500, 315000]);
});

test("Rumit and Stabilo each add 65% to the calculated Oracal price and are shown on the SK", async () => {
  const { jobs } = await order(print("oracal", 10, 20, { rumit: true }), print("oracal", 10, 20, { rumit: false }),
    print("oracal", 10, 20, { rumit: true }, 6), print("oracal", 50, 100, { rumit: true }), print("oracal", 10, 19.9, { rumit: true }));
  assert.deepEqual(jobs.map((j) => j.defaultPrice), [82500, 50000, 49500, 412500, 98505]);
  const stabilo = (await order(print("oracal", 10, 20, { stabilo: true }), print("oracal", 10, 20, { rumit: true, stabilo: true }),
    print("oracal", 10, 20, { rumit: true, stabilo: true }, 6))).jobs;
  assert.deepEqual(stabilo.map((j) => j.defaultPrice), [82500, 115000, 69000]);
  assert.deepEqual(jobSpecificationRows(stabilo[0]).map((r) => `${r.label} ${r.value}`), ["Ukuran 10 × 20 cm", "Rumit Tidak", "Stabilo Ya"]);
});

test("One Way and Backlite put the shorter side across the roll, while Albatros keeps the entered direction", async () => {
  const indoor = { lokasi: "Indoor" };
  const { jobs } = await order(
    print("one-way", 140, 100, indoor), print("one-way", 100, 140, indoor), print("one-way", 151, 151, indoor),
    print("backlite", 200, 60), print("backlite", 60, 200), print("backlite", 201, 201),
    print("albatros", 100, 60), print("albatros", 60, 100));
  assert.deepEqual(jobs.map((j) => j.defaultPrice), [245000, 245000, null, 300000, 300000, null, 150000, 125000]);
  assert.equal(jobSpecificationRows(jobs[3]).find((r) => r.label === "Lebar bahan").value, "L100");
  assert.equal(jobs[3].width, 200);
});

test("DTF has a strict 50 cm minimum, a special rate at exactly 50 cm and no rounding to 10 cm", async () => {
  await assert.rejects(order(print("dtf", 30, 49.99)), /minimal 50/);
  const { jobs } = await order(print("dtf", 30, 50), print("dtf", 30, 51), print("dtf", 30, 100),
    print("dtf", 0.6, 1.25, {}, 1, "m"), print("dtf", 300, 500, {}, 1, "mm"));
  assert.deepEqual(jobs.map((j) => j.defaultPrice), [65000, 63750, 125000, 156250, 65000]);
});

test("Bordir tiers are per SK line and per stitch per piece", async () => {
  await assert.rejects(order(item("bordir")), /tusuk/);
  const result = await order(...[1, 9, 10, 49, 50].map((q) => item("bordir", { tusuk: "1000" }, q)));
  assert.deepEqual(result.jobs.map((j) => j.defaultPrice), [5000, 5000, 4000, 4000, 3000]);
  await createInvoice(cashier, result.order.id, standardInvoice(result));
  assert.equal((await readInvoice(result.order.id)).invoice.total, 436000);
});

test("Umbul-umbul bills full lengths, preserves production counts, and recalculates on width-only revisions", async () => {
  const result = await order(...[50, 60, 70, 75, 150].map((w) => print("umbul-umbul", w, 225, {}, 3)));
  assert.deepEqual(result.jobs.map(invoiceQuantity), [1, 2, 2, 2, 3]);
  assert.ok(result.jobs.every((j) => j.quantity === 3 && j.defaultPrice === 225000));
  const job = result.jobs[0];
  const edit = form({ revision: result.order.updatedAt, customer: "Contoh" });
  for (const [key, value] of Object.entries({ product: job.productTypeId, width: 75, height: 225, unit: "cm", quantity: 3, revision: job.updatedAt })) {
    edit.set(job.id + ":" + key, value);
  }
  const id = result.order.id;
  await reviseJob(designer, id, job.id, edit);
  const revised = await readOrder(id, undefined, true);
  assert.equal(invoiceQuantity(revised.jobs[0]), 2);
  const invoice = await createInvoice(cashier, id, standardInvoice(revised));
  assert.equal((await readInvoice(id)).invoice.total, 2475000);
  const change = form({ invoiceId: invoice.id, revision: invoice.revision, orderRevision: invoice.revision });
  for (const j of revised.jobs) change.set("price:" + j.id, 200000);
  await correctInvoicePrices(cashier.id, id, change);
  assert.equal((await readInvoice(id)).invoice.total, 2200000);
});

test("One Way Konter is manual until configured, recomputed at checkout and frozen after billing", async () => {
  const { order: saved, jobs } = await order(print("one-way", 80, 120, { lokasi: "Indoor", konter: true }, 2));
  assert.equal(jobs[0].defaultPrice, null);
  const id = jobs[0].productTypeId;
  const update = (unitPrice) => writePrintRate(id, "Konter-Indoor-L100", form({ unitPrice }));
  assert.ok((await update(-1)).error);
  assert.ok((await update("100,000")).message);
  const pending = await readOrder(saved.id, undefined, true);
  assert.equal(pending.jobs[0].defaultPrice, 120000);
  assert.equal((await readOrder(saved.id)).jobs[0].defaultPrice, undefined);
  assert.ok((await update(110000)).message);
  await assert.rejects(createInvoice(cashier, saved.id, standardInvoice(pending)), /sudah berubah/);
  await createInvoice(cashier, saved.id, standardInvoice(await readOrder(saved.id, undefined, true)));
  assert.ok((await update("")).message);
  assert.equal((await readInvoice(saved.id)).invoice.total, 264000);
  assert.equal((await readOrder(saved.id, undefined, true)).jobs[0].defaultPrice, null);
});

test("Every fixed workbook combination is selectable on a real SK and matches its unit price", async () => {
  const fixed = rates.filter((r) => !r.extra && r.unitPrice !== null);
  assert.equal(fixed.length, 138);
  const items = fixed.map(({ productId, conditions, minimum }) => {
    const p = products.find((p) => p.id === productId);
    const values = { ...conditions };
    for (const field of productConfig(p).fields) {
      if (!fieldVisible(field, values)) continue;
      if (field.kind === "choice") values[field.key] ??= choiceOptions(field, values)[0];
      if (field.kind === "integer") values[field.key] ??= "1";
    }
    return item(productId, values, minimum);
  });
  const { jobs } = await order(...items);
  assert.deepEqual(jobs.map((j) => j.defaultPrice), fixed.map((r) => r.unitPrice));
});

test("Calendar rates apply per line up to the next threshold and missing prices stay manual", async () => {
  const { jobs } = await order(...[1, 24, 25, 49, 50, 99, 100, 101].map((q) => item("kalender-dinding", { lembar: "2" }, q)),
    item("kertas-stiker"), item("bordir-papan-nama"), item("mug"), item("id-card"), item("tali-id"),
    item("mockup", { dasar: "Sterofoam", ukuran: "40 × 60 cm", lapisan: "Baliho" }),
    item("mockup", { dasar: "Alvaboard", ukuran: "40x60", lapisan: "Baliho" }),
    item("jilid", { sampul: "Hardcover", ukuran: "A4", tebal: "6–7 cm" }));
  assert.deepEqual(jobs.map((j) => j.defaultPrice),
    [35000, 35000, 30000, 30000, 21000, 21000, 17000, 17000, 15000, 15000, 35000, 30000, 30000, 60000, null, null]);
});

test("Perforation adds a per-book fee, and Nota and perforation minimums are enforced", async () => {
  const hvs = { "warna-cetak": "Hitam Putih", ply: "1 ply", ukuran: "F4/5", perforasi: true };
  const ap = { ukuran: "F4/4", ketebalan: "Tipis", perforasi: true };
  await assert.rejects(order(item("kupon-hvs", hvs, 4)), /minimal 5/);
  await assert.rejects(order(item("kupon-ap", ap, 3)), /minimal 4/);
  await assert.rejects(order(item("nota", { ...hvs, ukuran: "F4/8" }, 7)), /minimal 8/);
  const { jobs } = await order(item("kupon-hvs", hvs, 5), item("kupon-hvs", { ...hvs, "bolak-balik": true }, 5),
    item("kupon-hvs", { ...hvs, ukuran: "A4/4" }, 5), item("nota", { ...hvs, ply: "2 ply", ukuran: "F4/8" }, 8),
    item("kupon-ap", ap, 4), item("kupon-ap", { ...ap, ketebalan: "Tebal", perforasi: false }),
    item("kupon-ap", { ...ap, ukuran: "F4/5", ketebalan: "Tebal", perforasi: false }),
    item("kupon-ap", { ...ap, ukuran: "F4/5", perforasi: false }));
  assert.deepEqual(jobs.map((j) => j.defaultPrice), [26000, 36000, 30000, 15000, 80000, 100000, 93000, 62000]);
});

test("Spiral caps thickness at 120, F4 softcover stops at 2 cm and only individual Mika is sold", async () => {
  const spiral = { sampul: "Spiral", spiral: "1 Sisi" };
  for (const lembar of ["", "121", "1.5"]) await assert.rejects(order(item("jilid", { ...spiral, lembar })), /Tebal|tebal/);
  await assert.rejects(order(item("jilid", { sampul: "Softcover", ukuran: "F4", tebal: "2–3 cm" })), /tebal/);
  await assert.rejects(order(item("jilid", { sampul: "Mika", mika: "Pak" })), /mika/);
  assert.equal(await db.value("SELECT COUNT(*) FROM stock_levels WHERE productId = ?", byKey.get("jilid")), 0);
  const { jobs } = await order(item("jilid", { ...spiral, lembar: "120" }),
    item("jilid", { sampul: "Softcover", ukuran: "F4" }),
    item("jilid", { sampul: "Mika", mika: "5.000 (JL5)" }, 3),
    item("artpaper", { gramasi: "230 gsm", sisi: "1 Sisi", "status-desain": "Desain" }));
  assert.deepEqual(jobs.map((j) => j.defaultPrice), [25000, 35000, 5000, null]);
});

test("Admin-defined categories, dropdowns, checkboxes and prices survive edits and preserve billed amounts", async () => {
  assert.ok((await writeCategory(null, form({ name: "Souvenir" }))).message);
  assert.ok((await writeCategory(null, form({ name: "souvenir" }))).error);
  const category = await db.value("SELECT id FROM product_categories WHERE name = 'Souvenir'");
  const id = Number((await db.run("INSERT INTO product_types (name, category_id, use_dimensions) VALUES ('Kotak', ?, 0)", category)).lastInsertRowid);
  const dropdown = { label: "Ukuran", kind: "choice", choices: "A\nB", active: "1" };
  assert.ok((await writeField(id, null, form({ ...dropdown, choices: "A\na" }))).error);
  assert.ok((await writeField(id, null, form(dropdown))).message);
  assert.ok((await writeField(id, null, form({ label: "Pita", kind: "check", active: "1" }))).message);
  const product = (await readOrderProducts("designer")).find((p) => p.id === id);
  assert.equal(product.category, "Souvenir");
  assert.equal(product.unitPrice, undefined);
  const [size, ribbon] = productConfig(product).fields;
  const base = { ["match:" + size.key]: "A", minimum: 1, unitPrice: "12,000" };
  assert.ok((await writeRate(id, null, form(base))).message);
  assert.ok((await writeRate(id, null, form(base))).error);
  assert.ok((await writeRate(id, null, form({ ...base, "match:unknown": "bad" }))).error);
  const extra = { ["match:" + ribbon.key]: "true", pricing: "extra", minimum: 1, unitPrice: 2000 };
  assert.ok((await writeRate(id, null, form(extra))).message);
  assert.ok((await writeRate(id, null, form({ ...extra, minimum: 10, unitPrice: 1000 }))).message);
  const withRibbon = { [size.key]: "A", [ribbon.key]: true };
  await assert.rejects(order(item(id, { [size.key]: "Z" })), /ukuran/);
  const { order: saved, jobs } = await order(item(id, withRibbon, 2), item(id, { [size.key]: "A" }), item(id, withRibbon, 10));
  assert.deepEqual(jobs.map((j) => j.defaultPrice), [14000, 12000, 13000]);
  assert.equal(jobs[0].hasDimensions, 0);
  assert.deepEqual(jobs[0].specifications.details, [{ label: "Ukuran", value: "A" }, { label: "Pita", value: "Ya" }]);
  const invoice = form({ orderRevision: saved.updatedAt, paymentStatus: "belum_bayar" });
  for (const job of jobs) invoice.set("standard:" + job.id, job.defaultPrice);
  await createInvoice(cashier, saved.id, invoice);
  const rate = await db.value("SELECT id FROM product_rates WHERE product_type_id = ? AND extra = 0", id);
  assert.ok((await writeRate(id, rate, form({ ...base, unitPrice: 0 }))).message);
  assert.ok((await writeCategory(category, form({ name: "Hadiah" }))).message);
  assert.ok((await writeField(id, product.customFields[0].id, form({ ...dropdown, label: "Ukuran kotak" }))).message);
  assert.ok((await writeField(id, product.customFields[0].id, form({ ...dropdown, choices: "B" }))).error);
  assert.equal((await readInvoice(saved.id)).invoice.total, 170000);
  assert.equal((await order(item(id, withRibbon))).jobs[0].defaultPrice, 2000);
});

test("Existing dropdowns accept new choices without changing existing prices or stock keys", async () => {
  const id = byKey.get("jilid");
  assert.ok((await writeChoices(id, "sampul", form({ choices: "spiral" }))).error);
  assert.ok((await writeChoices(byKey.get("x-banner"), "bahan", form({ choices: "Canvas" }))).error);
  assert.ok((await writeChoices(id, "sampul", form({ choices: "Ring" }))).message);
  assert.ok((await writeRate(id, null, form({ "match:sampul": "Ring", minimum: 1, unitPrice: 21000 }))).message);
  assert.ok((await writeChoices(id, "sampul", form({ choices: "" }))).error);
  const { jobs } = await order(item("jilid", { sampul: "Ring" }), item("jilid", { sampul: "Softcover", ukuran: "F4" }));
  assert.deepEqual(jobs.map((j) => j.defaultPrice), [21000, 35000]);
});
