import "server-only";

import { getDatabase, type DatabaseQueries } from "@/lib/db";
import { insertHistory, recordHistory } from "@/lib/history";
import { PAYMENT_METHOD, PAYMENT_STATUS, type PaymentMethod, type PaymentStatus, type ProductionStatus } from "@/lib/order-values";
import { recordPaymentChange } from "@/lib/transaction-recap";
import type { SessionUser } from "@/lib/auth";

export type ProductType = {
  id: number;
  name: string;
  requiresDesign: 0 | 1;
  active: 0 | 1;
  options: { id: number; name: string; active: 0 | 1 }[];
};

export type WorkItem = {
  productTypeId: number;
  optionId: number | null;
  width: number;
  height: number;
  unit: string;
  quantity: number;
};

type OrderSummary = {
  id: number;
  customerName: string;
  createdAt: number;
  invoiceId: string | null;
  paymentStatus: PaymentStatus | null;
};

type Order = OrderSummary & { phoneNumber: string; updatedAt: number };

export type Job = {
  id: string;
  product: string;
  productTypeId: number;
  option: string | null;
  optionId: number | null;
  width: number;
  height: number;
  unit: string;
  quantity: number;
  productionStatus: ProductionStatus;
  requiresDesign: 0 | 1;
  designerUsername: string;
  printedBy: string | null;
  printedAt: number | null;
  updatedAt: number;
};

export type Invoice = {
  id: string;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
  total: number;
  paid: number;
  createdAt: number;
  updatedAt: number;
};

type Payment = { status: PaymentStatus; method: PaymentMethod | null; paid: number };

export class OrderInputError extends Error {}

export async function readProductTypes(includeInactive = false, transaction?: DatabaseQueries): Promise<ProductType[]> {
  const db = transaction ?? await getDatabase();
  const all = includeInactive ? 1 : 0;
  const types = await db.all("SELECT id, name, active, requires_design AS requiresDesign FROM product_types WHERE ? OR active = 1 ORDER BY id", all) as Omit<ProductType, "options">[];
  const options = await db.all("SELECT id, name, active, product_type_id AS typeId FROM product_options WHERE ? OR active = 1 ORDER BY name", all) as (ProductType["options"][number] & { typeId: number })[];

  return types.map((type) => ({
    ...type,
    options: options.filter((option) => option.typeId === type.id).map(({ id, name, active }) => ({ id, name, active })),
  }));
}

export async function listOrders(query: string, page: number) {
  const pageSize = 25;
  const rows = await (await getDatabase()).all(`SELECT o.id, o.customer_name AS customerName, o.created_at AS createdAt,
      i.id AS invoiceId, i.payment_status AS paymentStatus,
      (SELECT COUNT(*) FROM jobs j WHERE j.order_id = o.id) AS jobCount,
      (SELECT id FROM jobs j WHERE j.order_id = o.id ORDER BY j.id LIMIT 1) AS firstJob
    FROM orders o LEFT JOIN invoices i ON i.order_id = o.id
    WHERE ? = '' OR instr(lower(o.customer_name), lower(?)) > 0
      OR instr(lower(i.id), lower(?)) > 0
      OR EXISTS (SELECT 1 FROM jobs j WHERE j.order_id = o.id AND instr(lower(j.id), lower(?)) > 0)
    ORDER BY o.created_at DESC, o.id DESC LIMIT ? OFFSET ?`, query, query, query, query, pageSize + 1, (page - 1) * pageSize) as
    (OrderSummary & { jobCount: number; firstJob: string | null })[];

  return { orders: rows.slice(0, pageSize), hasNext: rows.length > pageSize };
}

export async function readOrder(id: number, transaction?: DatabaseQueries): Promise<{ order: Order; jobs: Job[] } | null> {
  const db = transaction ?? await getDatabase();
  const order = await db.get(`SELECT o.id, o.customer_name AS customerName, o.phone_number AS phoneNumber, o.created_at AS createdAt, o.updated_at AS updatedAt,
      i.id AS invoiceId, i.payment_status AS paymentStatus
    FROM orders o LEFT JOIN invoices i ON i.order_id = o.id WHERE o.id = ?`, id) as Order | undefined;
  if (!order) return null;

  const jobs = await db.all(`SELECT j.id, p.name AS product, j.product_type_id AS productTypeId, opt.name AS "option",
      j.product_option_id AS optionId, j.width, j.height,
      j.dimension_unit AS unit, j.quantity, j.production_status AS productionStatus, p.requires_design AS requiresDesign,
      j.designer_username AS designerUsername, j.printed_by AS printedBy, j.printed_at AS printedAt, j.updated_at AS updatedAt
    FROM jobs j JOIN product_types p ON p.id = j.product_type_id
    LEFT JOIN product_options opt ON opt.id = j.product_option_id
    WHERE j.order_id = ? ORDER BY j.rowid`, id) as Job[];
  return { order, jobs };
}

export async function readInvoice(orderId: number, transaction?: DatabaseQueries) {
  const db = transaction ?? await getDatabase();
  const invoice = await db.get(`SELECT id, payment_status AS paymentStatus, payment_method AS paymentMethod,
      total_amount AS total, paid_amount AS paid, created_at AS createdAt, updated_at AS updatedAt
    FROM invoices WHERE order_id = ?`, orderId) as Invoice | undefined;
  if (!invoice) return null;

  const entries = await db.all("SELECT job_id AS jobId, unit_price AS price FROM invoice_items WHERE order_id = ?", orderId) as { jobId: string; price: number }[];
  return { invoice, prices: new Map(entries.map(({ jobId, price }) => [jobId, price])) };
}

export async function createOrder(user: SessionUser, customerName: string, phoneNumber: string, key: string, items: WorkItem[]) {
  const db = await getDatabase();
  return db.transaction(async (db) => {
    const existing = await db.value("SELECT id FROM orders WHERE created_by = ? AND request_key = ?", user.id, key) as number | undefined;
    if (existing !== undefined) return existing;

    const now = Date.now();
    const insert = await db.run("INSERT INTO orders (customer_name, phone_number, created_by, created_at, updated_at, request_key) VALUES (?, ?, ?, ?, ?, ?)",
      customerName, phoneNumber, user.id, now, now, key);
    const orderId = Number(insert.lastInsertRowid);
    const products = new Map((await readProductTypes(false, db)).map((product) => [product.id, product]));
    const insertJob = `INSERT INTO jobs (id, order_id, product_type_id, product_option_id, width, height,
      dimension_unit, quantity, production_status, designer_username, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    const jobStatements = items.flatMap((item, index) => {
      const sequence = String(index + 1).padStart(3, "0");
      const jobId = `SK-${formatOrderNumber(orderId)}-${sequence}`;
      const product = products.get(item.productTypeId);
      if (!product) throw new OrderInputError(`Jenis pada item ${index + 1} sudah tidak tersedia.`);
      if (item.optionId !== null && !product.options.some((option) => option.id === item.optionId)) {
        throw new OrderInputError(`Subjenis pada item ${index + 1} tidak tersedia untuk jenis tersebut.`);
      }

      const status = product.requiresDesign === 0 ? "cetak" : "desain";
      return [
        { sql: insertJob, args: [jobId, orderId, item.productTypeId, item.optionId, item.width, item.height, item.unit,
          item.quantity, status, user.username, now, now] },
        insertHistory({ actorId: user.id, orderId, jobId, type: "production_status", to: status, at: now }),
      ];
    });
    await db.batch(jobStatements);

    return orderId;
  });
}

export function formatOrderNumber(id: number) {
  return String(id).padStart(6, "0");
}

export function readNonnegativeInteger(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value.trim())) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

function readPayment(form: FormData, total: number): Payment {
  const status = form.get("paymentStatus");
  const method = form.get("paymentMethod") || null;
  if (typeof status !== "string" || !Object.hasOwn(PAYMENT_STATUS, status)) {
    throw new OrderInputError("Pilih status pembayaran.");
  }
  if (method !== null && (typeof method !== "string" || !Object.hasOwn(PAYMENT_METHOD, method))) {
    throw new OrderInputError("Jenis pembayaran tidak valid.");
  }

  const paid = status === "dibayar" ? total : status === "dp" ? readNonnegativeInteger(form.get("paidAmount")) : 0;
  if (paid === null || (status === "dp" && (paid === 0 || paid >= total))) {
    throw new OrderInputError("Uang muka harus lebih dari Rp0 dan kurang dari total nota.");
  }
  if (paid > 0 && method === null) throw new OrderInputError("Pilih jenis pembayaran untuk mencatat pembayaran.");

  return { status: status as PaymentStatus, method: method as PaymentMethod | null, paid };
}

export async function createInvoice(user: SessionUser, orderId: number, form: FormData) {
  const db = await getDatabase();
  await db.transaction(async (db) => {
    if (await db.get("SELECT 1 FROM invoices WHERE order_id = ?", orderId)) {
      throw new OrderInputError("Nota sudah dibuat. Muat ulang halaman untuk melihatnya.");
    }
    const jobs = await db.all("SELECT id, quantity FROM jobs WHERE order_id = ? ORDER BY id", orderId) as Pick<Job, "id" | "quantity">[];
    if (!jobs.length) throw new OrderInputError("Pesanan belum memiliki surat kerja.");

    const items = jobs.map((job) => {
      const price = readNonnegativeInteger(form.get(`price:${job.id}`));
      if (price === null) throw new OrderInputError(`Masukkan harga satuan dalam rupiah untuk ${job.id}.`);
      return { id: job.id, price, subtotal: price * job.quantity };
    });
    const total = items.reduce((sum, item) => sum + item.subtotal, 0);
    if (!Number.isSafeInteger(total)) throw new OrderInputError("Total nota terlalu besar. Periksa harga satuan.");
    const payment = readPayment(form, total);
    const now = Date.now();
    const invoiceId = `NOTA-${formatOrderNumber(orderId)}`;
    await db.run(`INSERT INTO invoices (id, order_id, payment_method, payment_status, total_amount, paid_amount, created_by,
      created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, invoiceId, orderId, payment.method, payment.status, total, payment.paid, user.id, now, now);

    await db.batch(items.map((item) => ({
      sql: "INSERT INTO invoice_items (job_id, order_id, unit_price) VALUES (?, ?, ?)",
      args: [item.id, orderId, item.price],
    })));
    await db.run("UPDATE orders SET updated_at = ? WHERE id = ?", now, orderId);
    await recordPaymentChange(db, { invoiceId, actorId: user.id, amount: payment.paid, method: payment.method, at: now });
    await recordHistory(db, { actorId: user.id, orderId, type: "payment_status", to: payment.status, at: now });
  });
}

export async function updatePayment(user: SessionUser, orderId: number, form: FormData) {
  const db = await getDatabase();
  await db.transaction(async (db) => {
    const current = await db.get<Pick<Invoice, "id" | "paymentStatus" | "paymentMethod" | "total" | "paid" | "updatedAt">>(`
      SELECT id, payment_status AS paymentStatus, payment_method AS paymentMethod, total_amount AS total,
        paid_amount AS paid, updated_at AS updatedAt FROM invoices WHERE order_id = ?`, orderId);
    if (!current) throw new OrderInputError("Buat nota sebelum memperbarui pembayaran.");
    if (readNonnegativeInteger(form.get("revision")) !== current.updatedAt) {
      throw new OrderInputError("Pembayaran sudah diperbarui. Muat ulang halaman untuk melihat data terkini.");
    }
    const payment = readPayment(form, current.total);
    if (payment.status === current.paymentStatus && payment.method === current.paymentMethod && payment.paid === current.paid) return;

    const now = Math.max(Date.now(), current.updatedAt + 1);
    await db.run(`UPDATE invoices SET payment_status = ?, payment_method = ?, paid_amount = ?, updated_at = ? WHERE order_id = ?`,
      payment.status, payment.method, payment.paid, now, orderId);
    await db.run("UPDATE orders SET updated_at = ? WHERE id = ?", now, orderId);
    await recordPaymentChange(db, {
      invoiceId: current.id, actorId: user.id, amount: payment.paid - current.paid, method: payment.method, at: now,
    });
    if (payment.status !== current.paymentStatus) {
      await recordHistory(db, { actorId: user.id, orderId, type: "payment_status", from: current.paymentStatus, to: payment.status, at: now });
    }
  });
}
