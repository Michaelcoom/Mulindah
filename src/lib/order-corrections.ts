import "server-only";

import { getDatabase, type DatabaseQueries } from "@/lib/db";
import { formText, validCustomerName, validPhoneNumber } from "@/lib/form-values";
import { recordHistory } from "@/lib/history";
import { isApproved, PAYMENT_METHOD, PRODUCTION_STATUS, type PaymentMethod, type PaymentStatus, type ProductionStatus } from "@/lib/order-values";
import { OrderInputError, readInvoice, readNonnegativeInteger, readOrder, readProductTypes, type Job, type ProductType } from "@/lib/orders";
import { isUsername } from "@/lib/password";
import { deletePickupFiles, queuePickupFileDeletion } from "@/lib/production-files";
import { recordPaymentChange } from "@/lib/transaction-recap";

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

function readCorrection(job: Job, form: FormData, products: ProductType[], billed: boolean) {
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

  const width = Number(formText(field("width")));
  const height = Number(formText(field("height")));
  const unit = formText(field("unit"));
  const quantity = readNonnegativeInteger(field("quantity"));
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || !unit || unit.length > 12 || !quantity) {
    throw new OrderInputError(`Periksa ukuran, satuan, dan jumlah untuk ${job.id}.`);
  }

  const status = formText(field("status"));
  if (!Object.hasOwn(PRODUCTION_STATUS, status)) throw new OrderInputError(`Status produksi tidak valid untuk ${job.id}.`);
  const designer = formText(field("designer")).toLowerCase();
  const operator = formText(field("operator"));
  if (!isUsername(designer) || operator.length > 80 || /[\u0000-\u001f\u007f]/.test(operator)) {
    throw new OrderInputError(`Periksa nama designer dan operator untuk ${job.id}.`);
  }
  const price = billed ? readNonnegativeInteger(field("price")) : null;
  if (billed && price === null) throw new OrderInputError(`Isi harga satuan untuk ${job.id}.`);

  return { job, type, option, width, height, unit, quantity, status: status as ProductionStatus, designer, operator: operator || null, price };
}

function readCorrectedPayment(form: FormData, total: number, previous: PaymentStatus) {
  const paid = readNonnegativeInteger(form.get("paid"));
  const method = formText(form.get("method"));
  if (!Number.isSafeInteger(total)) throw new OrderInputError("Total nota terlalu besar.");
  if (paid === null || paid > total) throw new OrderInputError("Jumlah dibayar harus antara Rp0 dan total nota.");
  if ((method && !Object.hasOwn(PAYMENT_METHOD, method)) || (paid > 0 && !method)) {
    throw new OrderInputError("Pilih jenis pembayaran untuk jumlah yang telah dibayar.");
  }

  let status: PaymentStatus = "belum_bayar";
  if (paid > 0) status = paid === total ? "dibayar" : "dp";
  if (total === 0 && previous === "dibayar") status = "dibayar";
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

    const products = await readProductTypes(true, db);
    const lines = jobs.map((job) => readCorrection(job, form, products, Boolean(invoice)));
    const total = lines.reduce((sum, line) => sum + line.quantity * (line.price ?? 0), 0);
    const payment = invoice ? readCorrectedPayment(form, total, invoice.paymentStatus) : null;
    const paymentStatus = payment?.status ?? null;
    for (const line of lines) {
      const { job, status, type } = line;
      const movesToPrint = status === "cetak" && (status !== job.productionStatus || type.id !== job.productTypeId);
      if (movesToPrint && type.requiresDesign && !isApproved(paymentStatus)) {
        throw new OrderInputError(`Catat DP atau pelunasan sebelum memindahkan ${job.id} ke antrean cetak.`);
      }
      if (status === "diambil" && status !== job.productionStatus && paymentStatus !== "dibayar" && !reason) {
        throw new OrderInputError(`Isi alasan pengambilan tanpa pelunasan untuk ${job.id}.`);
      }
    }

    const at = Math.max(Date.now(), order.updatedAt + 1, (invoice?.updatedAt ?? 0) + 1);
    const context = { actorId, orderId, reason: reason || undefined, at };
    let changed = await logCorrection(db, context, { customerName: order.customerName, phoneNumber: order.phoneNumber }, { customerName, phoneNumber });
    const updateJob = `UPDATE jobs SET product_type_id = ?, product_option_id = ?, width = ?, height = ?,
      dimension_unit = ?, quantity = ?, production_status = ?, designer_username = ?, printed_by = ?, printed_at = ?, updated_at = ?
      WHERE id = ?`;
    const upsertPrice = `INSERT INTO invoice_items (job_id, order_id, unit_price) VALUES (?,?,?)
      ON CONFLICT(job_id) DO UPDATE SET unit_price = excluded.unit_price`;

    for (const line of lines) {
      const { job, type, option, width, height, unit, quantity, status, designer, operator, price } = line;
      const oldPrice = billing?.prices.get(job.id) ?? null;
      const statusChanged = status !== job.productionStatus;
      const printedAt = operator ? job.printedAt ?? at : null;
      const jobContext = { ...context, jobId: job.id };
      const detailChanged = await logCorrection(db, jobContext, {
        product: job.product, option: job.option, width: job.width, height: job.height, unit: job.unit, quantity: job.quantity,
        designer: job.designerUsername, operator: job.printedBy, printedAt: job.printedAt, price: oldPrice,
      }, {
        product: type.name, option: option?.name ?? null, width, height, unit, quantity,
        designer, operator, printedAt, price,
      });
      if (statusChanged) {
        await recordHistory(db, { ...jobContext, type: "production_status", from: job.productionStatus, to: status });
      }
      if (statusChanged || detailChanged) {
        await db.run(updateJob, type.id, option?.id ?? null, width, height, unit, quantity, status, designer, operator, printedAt,
          Math.max(at, job.updatedAt + 1), job.id);
        changed = true;
      }
      if (statusChanged && status === "diambil") await queuePickupFileDeletion(db, job.id, at);
      if (price !== null && price !== oldPrice) await db.run(upsertPrice, job.id, orderId, price);
    }

    if (invoice && payment) {
      const statusChanged = payment.status !== invoice.paymentStatus;
      const detailChanged = await logCorrection(db, context, { total: invoice.total, paid: invoice.paid, method: invoice.paymentMethod },
        { total: payment.total, paid: payment.paid, method: payment.method });
      if (statusChanged) {
        await recordHistory(db, { ...context, type: "payment_status", from: invoice.paymentStatus, to: payment.status });
      }
      if (statusChanged || detailChanged) {
        await db.run("UPDATE invoices SET total_amount = ?, paid_amount = ?, payment_method = ?, payment_status = ?, updated_at = ? WHERE order_id = ?",
          payment.total, payment.paid, payment.method, payment.status, at, orderId);
        await recordPaymentChange(db, {
          invoiceId: invoice.id, actorId, amount: payment.paid - invoice.paid, method: payment.method, at, adjustment: true,
        });
        changed = true;
      }
    }

    if (changed) {
      await db.run("UPDATE orders SET customer_name = ?, phone_number = ?, updated_at = ? WHERE id = ?", customerName, phoneNumber, at, orderId);
    }
    return { changed, pickedUpJobs: lines.filter(({ status }) => status === "diambil").map(({ job }) => job.id) };
  });
  return { changed, filesRemoved: await deletePickupFiles(pickedUpJobs) };
}
