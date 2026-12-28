import "server-only";

import { getDatabase, type DatabaseQueries } from "@/lib/db";
import { formText, readRupiah, validCustomerName, validPhoneNumber } from "@/lib/form-values";
import { insertHistory, recordHistory } from "@/lib/history";
import { cashMethod, cashStatus, isApproved, isSettled, lineTotal, PAYMENT_METHOD, PRODUCTION_STATUS, type PaymentMethod, type PaymentStatus, type ProductionStatus } from "@/lib/order-values";
import { applyPrintDimensions, discountedTotal, OrderInputError, readInvoice, readInvoicePrices, readJobSpecifications, readNonnegativeInteger, readOrder, readOrderProducts, validDimensions, type Job, type ProductType } from "@/lib/orders";
import { isUsername } from "@/lib/password";
import { deletePickupFiles, queuePickupFileDeletion } from "@/lib/production-files";
import { paymentChanges } from "@/lib/transaction-recap";
import { productConfig, minimumQuantity, initialProductionStatus, skipsDesign, PHOTO_KEY } from "@/lib/catalog";
import type { SessionUser } from "@/lib/auth";
import { isFinished, syncFinishedStock } from "@/lib/stock-completion";
import { invoiceQuantity } from "@/lib/photo";

type FieldValues = Record<string, string | number | null>;
type HistoryContext = { actorId: number; orderId: number; jobId?: string; reason?: string; at: number };

async function logCorrection(db: DatabaseQueries, context: HistoryContext, before: FieldValues, after: FieldValues) {
  const changed = Object.keys(after).filter((key) => before[key] !== after[key]);
  if (!changed.length) return false;
  const select = (values: FieldValues) => Object.fromEntries(changed.map((key) => [key, values[key]]));
  await recordHistory(db, { ...context, type: "admin_edit", from: JSON.stringify(select(before)), to: JSON.stringify(select(after)) });
  return true;
}

function checkRevision(value: FormDataEntryValue | null, expected: number) {
  if (readNonnegativeInteger(value) !== expected) {
    throw new OrderInputError("Pesanan sudah berubah. Muat ulang halaman untuk melihat data terbaru.");
  }
}

// A change to any item invalidates unprinted previews, including a preview
// opened from a different item in the same group. Never reassign a printed QR.
async function regroupOpenSheets(db: DatabaseQueries, jobs: Job[]) {
  const locked = new Set(jobs.filter((job) => !isUnstarted(job))
    .map((job) => job.sheetId));
  const open = jobs.filter((job) => !locked.has(job.sheetId));
  if (!open.length) return;
  await db.run(`WITH editable AS (
      SELECT id, product_type_id, sheet_id FROM jobs WHERE id IN (SELECT value FROM json_each(?))
    )
    UPDATE jobs SET sheet_id = CASE WHEN sheet_id IS NOT NULL THEN (
      SELECT MIN(e.id) FROM editable e WHERE e.sheet_id IS NOT NULL AND e.product_type_id = jobs.product_type_id
    ) END, revision_number = revision_number + 1
    WHERE id IN (SELECT id FROM editable)`, JSON.stringify(open.map((job) => job.id)));
}

function readJobEdit(job: Job, form: FormData, products: ProductType[]) {
  const field = (name: string) => form.get(`${job.id}:${name}`);
  checkRevision(field("revision"), job.updatedAt);
  const productId = readNonnegativeInteger(field("product"));
  const type = products.find((product) => product.id === productId);
  if (!type || (!type.active && type.id !== job.productTypeId)) throw new OrderInputError(`Pilih jenis yang tersedia untuk ${job.id}.`);

  const optionValue = formText(field("option"));
  const optionId = optionValue ? readNonnegativeInteger(optionValue) : null;
  const option = type.options.find((entry) => entry.id === optionId);
  if (optionValue && (!option || (!option.active && option.id !== job.optionId))) {
    throw new OrderInputError(`Subjenis tidak sesuai untuk ${job.id}.`);
  }

  const typeChanged = type.id !== job.productTypeId;
  const config = productConfig(type);
  const hasDimensions = typeChanged ? !config || config.dimensions === "standard" : job.hasDimensions === 1;
  const width = hasDimensions ? Number(formText(field("width"))) : 1;
  const height = hasDimensions ? Number(formText(field("height"))) : 1;
  const unit = hasDimensions ? formText(field("unit")) : "cm";
  const quantity = readNonnegativeInteger(field("quantity"));
  const notes = field("notes") === null ? job.notes : formText(field("notes"));
  if (!validDimensions(width, height, unit) || !quantity) {
    throw new OrderInputError(`Periksa ukuran, satuan, dan jumlah untuk ${job.id}.`);
  }
  if (notes.length > 1000) throw new OrderInputError("Catatan maksimal 1000 karakter.");
  const rawSpecifications = formText(field("specifications"));
  let submitted: unknown = typeChanged ? undefined : job.specifications;
  if (rawSpecifications) {
    try { submitted = JSON.parse(rawSpecifications); } catch { throw new OrderInputError("Spesifikasi item tidak valid."); }
  }
  const validatePhoto = type.catalogKey === PHOTO_KEY && !hasDimensions;
  let specifications = typeChanged || rawSpecifications || validatePhoto
    ? readJobSpecifications(type, submitted, quantity, typeChanged ? undefined : job.specifications)
    : job.specifications;
  if (typeChanged || rawSpecifications || width !== job.width || height !== job.height || unit !== job.unit || quantity !== job.quantity) {
    specifications = applyPrintDimensions(type.catalogKey, { width, height, unit }, specifications);
  }
  if (!typeChanged && !rawSpecifications && quantity !== job.quantity) {
    const minimum = minimumQuantity(type.catalogKey, specifications.values ?? {});
    if (quantity < minimum) throw new OrderInputError(`${type.name} minimal ${minimum} buku.`);
  }
  const direct = type.requiresDesign === 0 || skipsDesign(specifications.values ?? {});
  return { job, type, option, width, height, unit, quantity, notes, specifications, hasDimensions, direct };
}

function readCorrection(job: Job, form: FormData, products: ProductType[], billed: boolean) {
  const line = readJobEdit(job, form, products);
  const field = (name: string) => form.get(`${job.id}:${name}`);
  let status = formText(field("status"));
  if (!Object.hasOwn(PRODUCTION_STATUS, status)) throw new OrderInputError(`Status produksi tidak valid untuk ${job.id}.`);
  const initial = initialProductionStatus(line.type.catalogKey, line.direct, line.specifications);
  if (status === "selesai_cetak" && (job.productionStatus !== status || initial !== "foto")) {
    throw new OrderInputError(`Selesaikan cetak ${job.id} di Ruang foto.`);
  }
  if ((job.catalogKey === PHOTO_KEY || initial === "foto") && status !== job.productionStatus &&
      (status === "selesai" || (status === "diambil" && job.productionStatus !== "selesai"))) {
    throw new OrderInputError(`Pindai ${job.id} di Pick-Up terlebih dahulu.`);
  }
  if (status === "foto" && initial !== "foto") status = initial;
  if (initial === "foto" && status !== "selesai_cetak" && status !== "selesai" && status !== "diambil") {
    status = "foto";
  } else if (!billed && initial === "kasir" && isUnstarted(job)) {
    if (status === "selesai" || status === "diambil") throw new OrderInputError(`Buat nota terlebih dahulu untuk ${job.id}.`);
    status = "kasir";
  } else if (status === "kasir" || (status === "desain" && line.direct)) {
    status = line.direct ? "cetak" : "desain";
  }
  const designer = formText(field("designer")).toLowerCase();
  const operator = formText(field("operator"));
  if (!isUsername(designer) || operator.length > 80 || /[\u0000-\u001f\u007f]/.test(operator)) {
    throw new OrderInputError(`Periksa nama designer dan operator untuk ${job.id}.`);
  }
  const price = billed ? readRupiah(field("price")) : null;
  if (billed && price === null) throw new OrderInputError(`Isi harga satuan untuk ${job.id}.`);

  return { ...line, status: status as ProductionStatus, designer, operator, price };
}

function isUnstarted(job: Job) {
  return !job.printOpened && job.productionStatus !== "selesai_cetak" && !isFinished(job.productionStatus);
}

export function canReviseJob(user: SessionUser, createdBy: number, job: Job) {
  return user.id === createdBy && isUnstarted(job) &&
    (job.catalogKey === PHOTO_KEY ? user.role === "photographer" : user.role === "designer");
}

export async function reviseJob(user: SessionUser, orderId: number, jobId: string, form: FormData) {
  const db = await getDatabase();
  return db.transaction(async (tx) => {
    const result = await readOrder(orderId, tx);
    const job = result?.jobs.find((entry) => entry.id === jobId);
    if (!result || !job || !canReviseJob(user, result.order.createdBy, job)) {
      throw new OrderInputError("SK sudah diproses atau Anda tidak memiliki akses untuk mengeditnya.");
    }
    const { order, jobs } = result;
    checkRevision(form.get("revision"), order.updatedAt);
    const products = await readOrderProducts(user.role, true, tx);
    const line = readJobEdit(job, form, products);
    const { type, option, width, height, unit, quantity, notes, specifications, hasDimensions, direct } = line;
    const customerName = formText(form.get("customer"));
    const phoneNumber = formText(form.get("phone"));
    if (!validCustomerName(customerName) || !validPhoneNumber(phoneNumber)) throw new OrderInputError("Periksa nama dan nomor HP pelanggan.");
    if ((customerName !== order.customerName || phoneNumber !== order.phoneNumber) &&
        jobs.some((item) => !canReviseJob(user, order.createdBy, item))) {
      throw new OrderInputError("Data pelanggan terkunci karena SK lain sudah diproses.");
    }
    if (order.invoiceId && form.get("voidInvoice") !== order.invoiceId) {
      throw new OrderInputError("Konfirmasi pembatalan nota lama terlebih dahulu.");
    }
    const at = Math.max(Date.now(), job.updatedAt + 1, order.updatedAt + 1);
    const reason = order.invoiceId ? `Revisi SK · ${order.invoiceId} dibatalkan` : "Revisi SK";
    const changed = await logCorrection(tx, { actorId: user.id, orderId, jobId, at, reason }, {
      customerName: order.customerName, phoneNumber: order.phoneNumber, product: job.product, option: job.option,
      width: job.width, height: job.height, unit: job.unit, quantity: job.quantity, notes: job.notes,
      specifications: JSON.stringify(job.specifications),
    }, { customerName, phoneNumber, product: type.name, option: option?.name ?? null, width, height, unit, quantity, notes,
      specifications: JSON.stringify(specifications) });
    if (!changed) throw new OrderInputError("Belum ada perubahan pada SK.");

    if (order.invoiceId) {
      await tx.run(`UPDATE invoices SET voided_at = ?, voided_by = ?, previous_order = ?
        WHERE id = ? AND voided_at IS NULL`, at, user.id, JSON.stringify(result), order.invoiceId);
    }
    const status = initialProductionStatus(type.catalogKey, direct, specifications);
    await tx.run(`UPDATE jobs SET product_type_id = ?, product_option_id = ?, width = ?, height = ?, dimension_unit = ?,
      quantity = ?, notes = ?, specifications = ?, has_dimensions = ?, direct_to_print = ?, production_status = ?,
      printed_by = NULL, printed_at = NULL, updated_at = ? WHERE id = ?`,
      type.id, option?.id ?? null, width, height, unit, quantity, notes, JSON.stringify(specifications),
      Number(hasDimensions), Number(direct), status, at, jobId);
    // Voiding a shared nota also holds the other unstarted Desain Jadi items.
    if (order.invoiceId) {
      const waiting = jobs.filter((item) => item.id !== jobId && !item.printOpened && item.productionStatus === "cetak"
        && initialProductionStatus(item.catalogKey, Boolean(item.directToPrint), item.specifications) === "kasir");
      await tx.batch(waiting.flatMap((item) => [
        { sql: "UPDATE jobs SET production_status = 'kasir', updated_at = ? WHERE id = ?", args: [at, item.id] },
        insertHistory({ actorId: user.id, orderId, jobId: item.id, type: "production_status", from: "cetak", to: "kasir", reason, at }),
      ]));
    }
    await regroupOpenSheets(tx, jobs);
    await tx.run("UPDATE orders SET customer_name = ?, phone_number = ?, updated_at = ? WHERE id = ?", customerName, phoneNumber, at, orderId);
    await recordHistory(tx, { actorId: user.id, orderId, jobId, type: "production_status", from: job.productionStatus, to: status, reason, at });
    return order.invoiceId;
  });
}

export async function correctInvoicePrices(actorId: number, orderId: number, form: FormData) {
  return (await getDatabase()).transaction(async (db) => {
    const billing = await readInvoice(orderId, db);
    if (!billing || billing.invoice.id !== form.get("invoiceId")) {
      throw new OrderInputError("Nota sudah berubah. Muat ulang halaman untuk melihat nota terbaru.");
    }
    const { invoice, prices } = billing;
    checkRevision(form.get("revision"), invoice.updatedAt);
    const result = await readOrder(orderId, db);
    if (!result?.jobs.length) throw new OrderInputError("Nota tidak memiliki surat kerja.");
    checkRevision(form.get("orderRevision"), result.order.updatedAt);
    const { items, total, discount } = readInvoicePrices(result.jobs, form);
    const changed = items.filter((item) => prices.get(item.id) !== item.price);
    // An untouched older nota submits its exact discount, before rounding.
    const sameDiscount = discount === invoice.discount || readNonnegativeInteger(form.get("discount") ?? "0") === invoice.discount;
    if (!changed.length && sameDiscount) {
      if (form.get("intent") === "print") return { id: invoice.id, revision: invoice.updatedAt };
      throw new OrderInputError("Belum ada perubahan harga.");
    }

    // Reprice the invoice only. No payment or refund is recorded here.
    const { paid, paymentStatus: previous } = invoice;
    let status = previous;
    if (paid > 0 && paid >= total) status = "dibayar";
    else if (previous === "dibayar" && paid < total) status = paid > 0 ? "dp" : "belum_bayar";
    const at = Math.max(Date.now(), result.order.updatedAt + 1, invoice.updatedAt + 1);
    const context = { actorId, orderId, at, reason: `Edit nota ${invoice.id}` };
    await db.batch([
      ...(discount === invoice.discount ? [] : [insertHistory({ ...context, type: "admin_edit",
        from: JSON.stringify({ discount: invoice.discount }), to: JSON.stringify({ discount }) })]),
      ...changed.flatMap(({ id, price }) => [
        { sql: upsertPrice, args: [invoice.id, id, orderId, price] },
        insertHistory({ ...context, jobId: id, type: "admin_edit",
          from: JSON.stringify({ price: prices.get(id) ?? null }), to: JSON.stringify({ price }) }),
      ]),
      {
        sql: `UPDATE invoices SET rounded = 1, discount_amount = ?, total_amount = ?, paid_amount = ?, excess_paid = ?, payment_status = ?,
          bon_spesial = ?, updated_at = ? WHERE id = ?`,
        args: [discount, total, Math.min(paid, total), Math.max(0, paid - total), cashStatus(status, paid),
          Number(status === "bon_spesial"), at, invoice.id],
      },
      { sql: "UPDATE orders SET updated_at = ? WHERE id = ?", args: [at, orderId] },
      ...(status === previous ? [] : [insertHistory({ ...context, type: "payment_status", from: previous, to: status })]),
    ]);
    return { id: invoice.id, revision: at };
  });
}

const upsertPrice = `INSERT INTO invoice_items (invoice_id, job_id, order_id, unit_price) VALUES (?,?,?,?)
  ON CONFLICT(invoice_id, job_id) DO UPDATE SET unit_price = excluded.unit_price`;

function readCorrectedPayment(form: FormData, total: number, previous: PaymentStatus, previousMethod: PaymentMethod | null, previousPaid: number) {
  const paid = readRupiah(form.get("paid"));
  const method = formText(form.get("method"));
  if (!Number.isSafeInteger(total)) throw new OrderInputError("Total nota terlalu besar.");
  if (paid === null || (paid > total && paid !== previousPaid)) throw new OrderInputError("Jumlah dibayar harus antara Rp0 dan total nota.");
  if ((method && !Object.hasOwn(PAYMENT_METHOD, method)) || (method === "transfer" && previousMethod !== "transfer") || (paid > 0 && !method)) {
    throw new OrderInputError("Pilih jenis pembayaran untuk jumlah yang telah dibayar.");
  }

  let status: PaymentStatus = "belum_bayar";
  if (paid > 0) status = paid >= total ? "dibayar" : "dp";
  if (total === 0 && previous === "dibayar") status = "dibayar";
  if (form.get("bonSpesial") === "on" && (paid < total || (total === 0 && !paid))) status = "bon_spesial";
  if (method === "hutang") {
    if (paid || form.get("bonSpesial") === "on") {
      throw new OrderInputError("Hutang hanya berlaku jika jumlah dibayar Rp0 dan Bon Spesial tidak dipilih.");
    }
    status = "hutang";
  }
  return { total, paid, method: (method || null) as PaymentMethod | null, status };
}

export async function correctOrder(actorId: number, orderId: number, form: FormData) {
  const db = await getDatabase();
  const { changed, pickedUpJobs } = await db.transaction(async (db) => {
    const result = await readOrder(orderId, db);
    if (!result) throw new OrderInputError("Pesanan tidak ditemukan.");
    const { order, jobs } = result;
    checkRevision(form.get("revision"), order.updatedAt);
    const billing = await readInvoice(orderId, db);
    const invoice = billing?.invoice;
    if (invoice) checkRevision(form.get("invoiceRevision"), invoice.updatedAt);

    const customerName = formText(form.get("customer"));
    const phoneNumber = formText(form.get("phone"));
    const reason = formText(form.get("reason"));
    if (!validCustomerName(customerName) || !validPhoneNumber(phoneNumber)) throw new OrderInputError("Periksa nama dan nomor HP pelanggan.");
    if (reason.length > 500) throw new OrderInputError("Alasan maksimal 500 karakter.");

    const products = await readOrderProducts("admin", true, db);
    const lines = jobs.map((job) => readCorrection(job, form, products, Boolean(invoice)));
    const subtotal = lines.reduce((sum, line) => sum + lineTotal(line.price ?? 0, invoiceQuantity(line)), 0);
    // Corrections that leave the prices alone must not round a nota already issued.
    const repriced = lines.some((line) => line.price !== billing?.prices.get(line.job.id) || invoiceQuantity(line) !== invoiceQuantity(line.job));
    const total = invoice && !repriced ? invoice.total : discountedTotal(subtotal, invoice?.discount ?? 0);
    const discount = repriced ? subtotal - total : invoice?.discount ?? 0;
    const payment = invoice ? readCorrectedPayment(form, total, invoice.paymentStatus, invoice.paymentMethod, invoice.paid) : null;
    const paymentStatus = payment?.status ?? null;
    if (paymentStatus === "hutang" && invoice?.paid) {
      throw new OrderInputError("Nota yang sudah menerima pembayaran tidak dapat diubah menjadi Hutang.");
    }
    for (const line of lines) {
      const { job, status, type } = line;
      const movesToPrint = status === "cetak" && (status !== job.productionStatus || type.id !== job.productTypeId);
      if (movesToPrint && !line.direct && !isApproved(paymentStatus)) {
        throw new OrderInputError(`Catat DP, Lunas, Bon Spesial, atau Hutang sebelum memindahkan ${job.id} ke antrean cetak.`);
      }
      if (status === "diambil" && paymentStatus === "hutang" && (status !== job.productionStatus || invoice?.paymentStatus !== "hutang")) {
        throw new OrderInputError(`Lunasi Hutang sebelum pengambilan ${job.id}.`);
      }
      if (status === "diambil" && status !== job.productionStatus && !isSettled(paymentStatus) && !reason) {
        throw new OrderInputError(`Isi alasan pengambilan tanpa pelunasan untuk ${job.id}.`);
      }
    }

    const at = Math.max(Date.now(), order.updatedAt + 1, (invoice?.updatedAt ?? 0) + 1);
    const context = { actorId, orderId, reason: reason || undefined, at };
    let changed = await logCorrection(db, context, { customerName: order.customerName, phoneNumber: order.phoneNumber }, { customerName, phoneNumber });
    const updateJob = `UPDATE jobs SET product_type_id = ?, product_option_id = ?, width = ?, height = ?,
      dimension_unit = ?, quantity = ?, production_status = ?, designer_username = ?, printed_by = ?, printed_at = ?, updated_at = ?,
      has_dimensions = ?, direct_to_print = ?, notes = ?, specifications = ?
      WHERE id = ?`;

    for (const line of lines) {
      const { job, type, option, width, height, unit, quantity, status, designer, price, notes, specifications, hasDimensions, direct } = line;
      const operator = line.operator || null;
      const oldPrice = billing?.prices.get(job.id) ?? null;
      const statusChanged = status !== job.productionStatus;
      const printedAt = operator ? job.printedAt ?? at : null;
      const jobContext = { ...context, jobId: job.id };
      const detailChanged = await logCorrection(db, jobContext, {
        product: job.product, option: job.option, width: job.width, height: job.height, unit: job.unit, quantity: job.quantity,
        designer: job.designerUsername, operator: job.printedBy, printedAt: job.printedAt, price: oldPrice,
        notes: job.notes, specifications: JSON.stringify(job.specifications),
      }, {
        product: type.name, option: option?.name ?? null, width, height, unit, quantity,
        designer, operator, printedAt, price, notes, specifications: JSON.stringify(specifications),
      });
      if (statusChanged) {
        await recordHistory(db, { ...jobContext, type: "production_status", from: job.productionStatus, to: status });
      }
      if (statusChanged || detailChanged) {
        await db.run(updateJob, type.id, option?.id ?? null, width, height, unit, quantity, status, designer, operator, printedAt,
          Math.max(at, job.updatedAt + 1), hasDimensions ? 1 : 0, direct ? 1 : 0, notes, JSON.stringify(specifications), job.id);
        changed = true;
      }
      if (statusChanged && status === "diambil") await queuePickupFileDeletion(db, job.id, at);
      if (invoice && price !== null && price !== oldPrice) await db.run(upsertPrice, invoice.id, job.id, orderId, price);
    }

    if (invoice && repriced) await db.run("UPDATE invoices SET rounded = 1, discount_amount = ? WHERE id = ?", discount, invoice.id);
    if (invoice && payment) {
      const statusChanged = payment.status !== invoice.paymentStatus;
      const detailChanged = await logCorrection(db, context, { total: invoice.total, discount: invoice.discount, paid: invoice.paid, method: invoice.paymentMethod },
        { total: payment.total, discount, paid: payment.paid, method: payment.method });
      if (statusChanged) {
        await recordHistory(db, { ...context, type: "payment_status", from: invoice.paymentStatus, to: payment.status });
      }
      if (statusChanged || detailChanged) {
        await db.run("UPDATE invoices SET total_amount = ?, paid_amount = ?, excess_paid = ?, payment_method = ?, payment_status = ?, bon_spesial = ?, hutang = ?, updated_at = ? WHERE id = ?",
          payment.total, Math.min(payment.paid, total), Math.max(0, payment.paid - total), cashMethod(payment.method), cashStatus(payment.status, payment.paid),
          Number(payment.status === "bon_spesial"), Number(payment.status === "hutang"), at, invoice.id);
        await db.batch(paymentChanges({
          invoiceId: invoice.id, actorId, amount: payment.paid - invoice.paid, method: payment.method, at, adjustment: true,
        }));
        changed = true;
      }
    }

    if (changed) {
      await regroupOpenSheets(db, jobs);
      await syncFinishedStock(db, actorId, at, lines
        .filter(({ job, status }) => isFinished(job.productionStatus) || isFinished(status))
        .map(({ job }) => ({ id: job.id, wasFinished: isFinished(job.productionStatus) })));
      await db.run("UPDATE orders SET customer_name = ?, phone_number = ?, updated_at = ? WHERE id = ?", customerName, phoneNumber, at, orderId);
    }
    return { changed, pickedUpJobs: lines.filter(({ status }) => status === "diambil").map(({ job }) => job.id) };
  });
  return { changed, filesRemoved: await deletePickupFiles(pickedUpJobs) };
}
