import "server-only";

import { getDatabase, type DatabaseQueries } from "@/lib/db";
import { readRupiah } from "@/lib/form-values";
import { invoiceQuantity, quotePhoto, selectableSizes, type PhotoSize } from "@/lib/photo";
import { readPhotoSizes } from "@/lib/photo-sizes";
import { printLayout, printPrice } from "@/lib/print-pricing";
import { invoiceAndDateFilter, sheetFilter, type TableFilters } from "@/lib/table-filters";
import { insertHistory } from "@/lib/history";
import { cashMethod, cashStatus, lineTotal, roundRupiah, PAYMENT_METHOD, PAYMENT_STATUS, type PaymentMethod, type PaymentStatus, type ProductionStatus } from "@/lib/order-values";
import { paymentChanges } from "@/lib/transaction-recap";
import { hasOpenedPrint, HAS_OPENED_SK_PRINT } from "@/lib/production";
import type { SessionUser } from "@/lib/auth";
import type { PriceList } from "@/lib/item-price";
import { productConfig, minimumQuantity, normalizeFieldText, type CustomField, choiceOptions, fieldVisible, initialProductionStatus, skipsDesign, normalizeSashModel, PHOTO_KEY, PRINT_POSITIONS, SASH_KEY, SASH_SLOTS,
  STAMP_COLORS, STAMP_COLOR_KEYS, type CatalogValues, type JobSpecifications, type PrintSize } from "@/lib/catalog";

export type ProductType = {
  id: number;
  name: string;
  requiresDesign: 0 | 1;
  active: 0 | 1;
  catalogKey: string | null;
  categoryId: number;
  category: string;
  useDimensions: number;
  customFields: CustomField[];
  choiceAdditions: Record<string, string[]>;
  photoSizes?: PhotoSize[];
  prices?: PriceList;
  unitPrice?: number | null;
  options: { id: number; name: string; active: 0 | 1; unitPrice?: number | null }[];
};

export type WorkItem = {
  productTypeId: number;
  optionId: number | null;
  width: number;
  height: number;
  unit: string;
  quantity: number;
  notes: string;
  specifications: unknown;
};

type OrderSummary = {
  id: number;
  customerName: string;
  createdAt: number;
  invoiceId: string | null;
  paymentStatus: PaymentStatus | null;
};

type Order = OrderSummary & { phoneNumber: string; updatedAt: number; createdBy: number };

export type Job = {
  id: string;
  defaultPrice?: number | null;
  sheetId: string;
  product: string;
  productTypeId: number;
  catalogKey: string | null;
  option: string | null;
  optionId: number | null;
  width: number;
  height: number;
  unit: string;
  quantity: number;
  hasDimensions: 0 | 1;
  directToPrint: 0 | 1;
  notes: string;
  specifications: JobSpecifications;
  productionStatus: ProductionStatus;
  requiresDesign: 0 | 1;
  designerUsername: string;
  printedBy: string | null;
  printedAt: number | null;
  printOpened: number;
  updatedAt: number;
};

export type Invoice = {
  id: string;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
  discount: number;
  rounded: 0 | 1;
  total: number;
  paid: number;
  createdAt: number;
  updatedAt: number;
};

type Payment = { status: PaymentStatus; method: PaymentMethod | null; paid: number };

export class OrderInputError extends Error {}

export async function readProductTypes(includeInactive = false, transaction?: DatabaseQueries, includePrices = false): Promise<ProductType[]> {
  const db = transaction ?? await getDatabase();
  const all = includeInactive ? 1 : 0;
  const rows = await db.all<Omit<ProductType, "options" | "customFields" | "choiceAdditions"> & {
    fields: string; additions: string; optionId: number | null; optionName: string; optionActive: 0 | 1; optionPrice?: number | null }>(
    `SELECT p.id, p.name, p.active, p.catalog_key AS catalogKey, p.requires_design AS requiresDesign,
      c.id AS categoryId, c.name AS category, p.use_dimensions AS useDimensions, p.choice_additions AS additions,
      (SELECT json_group_array(json_object('id', f.id, 'label', f.label, 'active', f.active, 'choices', json(f.choices)))
        FROM product_fields f WHERE f.product_type_id = p.id AND (? OR f.active = 1)) AS fields,
      ${includePrices ? "p.unit_price AS unitPrice, opt.unit_price AS optionPrice," : ""}
      opt.id AS optionId, opt.name AS optionName, opt.active AS optionActive
    FROM product_types p JOIN product_categories c ON c.id = COALESCE(p.category_id, 1) LEFT JOIN product_options opt ON opt.product_type_id = p.id AND (? OR opt.active = 1)
    WHERE ? OR p.active = 1 ORDER BY p.id, opt.name`, all, all, all);
  const types = new Map<number, ProductType>();
  for (const { optionId, optionName, optionActive, optionPrice, fields, additions, ...row } of rows) {
    if (!types.has(row.id)) {
      const customFields: CustomField[] = JSON.parse(fields);
      customFields.sort((a, b) => a.id - b.id);
      types.set(row.id, { ...row, customFields, choiceAdditions: JSON.parse(additions), options: [] });
    }
    if (optionId !== null) types.get(row.id)!.options.push({ id: optionId, name: optionName, active: optionActive, unitPrice: optionPrice });
  }
  return [...types.values()];
}

export async function readOrderProducts(role: SessionUser["role"], includeInactive = false, transaction?: DatabaseQueries) {
  const products = (await readProductTypes(includeInactive, transaction))
    .filter((product) => role === "admin" || canSelectProduct(role, product));
  const photo = products.find((product) => product.catalogKey === PHOTO_KEY);
  if (photo) {
    const sizes = await readPhotoSizes(transaction);
    photo.photoSizes = includeInactive ? sizes : selectableSizes(sizes);
  }
  return products;
}

export async function listOrders(query: string, page: number, photographerId: number | null = null, filters: TableFilters = {}) {
  const pageSize = 25;
  const sheets = sheetFilter(filters);
  const invoices = invoiceAndDateFilter(filters, "o.created_at");
  const direction = filters.urut === "terlama" ? "ASC" : "DESC";
  const rows = await (await getDatabase()).all(`SELECT o.id, o.customer_name AS customerName, o.created_at AS createdAt,
      i.id AS invoiceId, i.effective_status AS paymentStatus,
      (SELECT json_group_array(json_object('id', j.id, 'status', j.production_status, 'printing',
        CASE WHEN j.production_status = 'cetak' THEN ${HAS_OPENED_SK_PRINT} ELSE 0 END))
        FROM work_sheets j WHERE j.order_id = o.id) AS work
    FROM orders o LEFT JOIN invoice_status i ON i.order_id = o.id
    WHERE (? IS NULL OR (o.created_by = ? AND NOT EXISTS (
      SELECT 1 FROM jobs j JOIN product_types p ON p.id = j.product_type_id
      WHERE j.order_id = o.id AND p.catalog_key IS NOT 'foto'
    ))) AND (? = '' OR instr(lower(o.customer_name), lower(?)) > 0
      OR EXISTS (SELECT 1 FROM invoices past WHERE past.order_id = o.id AND instr(lower(past.id), lower(?)) > 0)
      OR EXISTS (SELECT 1 FROM jobs j WHERE j.order_id = o.id AND instr(lower(j.id), lower(?)) > 0))${invoices.sql}
      ${sheets.sql && `AND EXISTS (SELECT 1 FROM work_sheets j WHERE j.order_id = o.id${sheets.sql})`}
    ORDER BY o.created_at ${direction}, o.id ${direction} LIMIT ? OFFSET ?`, photographerId, photographerId, query, query, query, query,
    ...invoices.args, ...sheets.args,
    pageSize + 1, (page - 1) * pageSize) as
    (OrderSummary & { work: string })[];

  const orders = rows.slice(0, pageSize).map(({ work, ...row }) => ({
    ...row, jobs: JSON.parse(work) as { id: string; status: ProductionStatus; printing: number }[],
  }));
  return { orders, hasNext: rows.length > pageSize };
}

export async function readOrder(id: number, transaction?: DatabaseQueries, includePrices = false): Promise<{ order: Order; jobs: Job[] } | null> {
  const db = transaction ?? await getDatabase();
  type JobRow = Omit<Job, "specifications"> & { specifications: string; surcharge?: number; printRates?: string };
  const rows = await db.all<JobRow & Omit<Order, "id" | "updatedAt"> & { orderUpdatedAt: number }>(`
    SELECT o.customer_name AS customerName, o.phone_number AS phoneNumber, o.created_at AS createdAt,
      o.updated_at AS orderUpdatedAt, o.created_by AS createdBy, i.id AS invoiceId, i.effective_status AS paymentStatus,
      j.id, COALESCE(j.sheet_id, j.id) AS sheetId, p.name AS product, j.product_type_id AS productTypeId, opt.name AS "option", p.catalog_key AS catalogKey,
      ${includePrices ? `(SELECT base_price FROM job_price_parts WHERE id = j.id) AS defaultPrice,
        (SELECT extra FROM job_price_parts WHERE id = j.id) AS surcharge,
        (SELECT json_group_object(code, unit_price) FROM print_rates WHERE product_type_id = p.id) AS printRates,` : ""}
      j.product_option_id AS optionId, j.width, j.height,
      j.dimension_unit AS unit, j.quantity, j.production_status AS productionStatus,
      CASE WHEN j.direct_to_print = 1 THEN 0 ELSE p.requires_design END AS requiresDesign,
      j.has_dimensions AS hasDimensions, j.direct_to_print AS directToPrint, j.notes, j.specifications,
      j.designer_username AS designerUsername, j.printed_by AS printedBy, j.printed_at AS printedAt,
      ${hasOpenedPrint("sheet")} AS printOpened, j.updated_at AS updatedAt
    FROM orders o LEFT JOIN invoice_status i ON i.order_id = o.id
    LEFT JOIN jobs j ON j.order_id = o.id
    LEFT JOIN jobs sheet ON sheet.id = COALESCE(j.sheet_id, j.id)
    LEFT JOIN product_types p ON p.id = j.product_type_id
    LEFT JOIN product_options opt ON opt.id = j.product_option_id
    WHERE o.id = ? ORDER BY j.rowid`, id);
  if (!rows.length) return null;
  const { customerName, phoneNumber, createdAt, orderUpdatedAt, createdBy, invoiceId, paymentStatus } = rows[0];
  const order = { id, customerName, phoneNumber, createdAt, updatedAt: orderUpdatedAt, createdBy, invoiceId, paymentStatus };
  // An unbilled SK still needs its standard price after a size has been deactivated.
  const photoSizes = includePrices && rows.some((row) => row.catalogKey === PHOTO_KEY) ? await readPhotoSizes(db) : [];
  const jobs = rows.flatMap(({ customerName, phoneNumber, createdAt, orderUpdatedAt, createdBy, invoiceId, paymentStatus, surcharge, printRates, ...job }) => {
    if (job.id === null) return [];
    const specifications = readStoredJobSpecifications(job.catalogKey, job.specifications);
    if (includePrices && job.catalogKey === PHOTO_KEY && specifications.values?.category) {
      job.defaultPrice = quotePhoto(photoSizes, specifications.values, specifications.photoPrints)?.unitPrice ?? null;
    } else if (includePrices) {
      // Legacy Umbul-umbul orders used a per-piece price. Keep that basis until revised.
      const canCalculate = job.catalogKey !== "umbul-umbul" || specifications.piecesPerWidth;
      if (job.defaultPrice == null && canCalculate && printRates && printRates !== "{}") {
        job.defaultPrice = printPrice(job.catalogKey, job, specifications.values ?? {}, JSON.parse(printRates));
      }
      if (job.defaultPrice != null) job.defaultPrice += surcharge ?? 0;
    }
    return [{ ...job, specifications }];
  });
  return { order, jobs };
}

function readStoredJobSpecifications(catalogKey: string | null, raw: string): JobSpecifications {
  const specifications = JSON.parse(raw) as JobSpecifications;
  // Map older controls for editing while preserving printed SK details.
  const values = specifications.values;
  if ((catalogKey === "kupon-ap" || catalogKey === "kupon-hvs") && typeof values?.perforasi === "string") {
    values["jenis-perforasi"] = values.perforasi;
    values.perforasi = true;
  }
  if (catalogKey === SASH_KEY && (values?.warna === "Hitam pita" || values?.warna === "Hitam renda")) {
    values.hiasan ??= values.warna === "Hitam pita" ? "Pita" : "Renda";
    values.warna = "Hitam";
  }
  const model = specifications.values?.model;
  if (catalogKey !== SASH_KEY || typeof model !== "string") return specifications;
  const currentModel = normalizeSashModel(model);
  if (currentModel === model) return specifications;

  return {
    ...specifications,
    values: { ...specifications.values, model: currentModel },
    details: specifications.details?.map((detail) => (
      detail.label === "Model selempang" && detail.value === model ? { ...detail, value: currentModel } : detail
    )),
  };
}

function canSelectProduct(role: SessionUser["role"], product: ProductType) {
  return role === "photographer" ? product.catalogKey === PHOTO_KEY : role === "designer" && product.catalogKey !== PHOTO_KEY;
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function readSpecText(value: unknown, label: string, maximum = 160) {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length > maximum) throw new OrderInputError(`${label} maksimal ${maximum} karakter.`);
  return text;
}

export function validDimensions(width: number, height: number, unit: string) {
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 && Boolean(unit) && unit.length <= 12;
}

export function applyPrintDimensions(key: string | null, size: Pick<WorkItem, "width" | "height" | "unit">, specs: JobSpecifications) {
  if (key !== "dtf" && key !== "umbul-umbul") return specs;
  const layout = printLayout(key, size);
  if (key === "dtf" && (!layout || layout.length < 50)) {
    throw new OrderInputError("Panjang DTF minimal 50 cm. Gunakan satuan mm, cm, atau m.");
  }
  return key === "umbul-umbul" ? { ...specs, piecesPerWidth: layout?.across } : specs;
}

export function readJobSpecifications(product: ProductType, raw: unknown, quantity: number, previous?: JobSpecifications): JobSpecifications {
  const { catalogKey } = product;
  const config = productConfig(product);
  if (!config) return {};
  const submitted = objectValue(raw);
  const inputs = objectValue(submitted.values);
  if (catalogKey === PHOTO_KEY) {
    const quote = quotePhoto(selectableSizes(product.photoSizes ?? [], previous), inputs, submitted.photoPrints);
    if (!quote) throw new OrderInputError(inputs.service === "Foto Gaya" && !/^[1-5]$/.test(String(inputs.people))
      ? "Foto Gaya hanya untuk 1–5 orang." : "Periksa layanan foto, ukuran, dan jumlah cetak.");
    if (quote.session && quantity !== 1) throw new OrderInputError("Gunakan satu item per sesi Pas Foto.");
    if (quote.printCopies !== undefined && quote.printCopies !== quantity) throw new OrderInputError("Jumlah cetak foto tidak sesuai dengan rincian ukuran.");
    if (!Number.isSafeInteger(quote.unitPrice * invoiceQuantity({ specifications: quote.specifications, quantity }))) {
      throw new OrderInputError("Jumlah foto terlalu besar.");
    }
    return quote.specifications;
  }
  const values: CatalogValues = {};
  const details: NonNullable<JobSpecifications["details"]> = [];
  for (const field of config.fields ?? []) {
    if (!fieldVisible(field, values)) continue;
    if (field.kind === "stampColors") {
      for (const [index, key] of STAMP_COLOR_KEYS.entries()) {
        if (index > 0 && !Object.hasOwn(inputs, key)) continue;
        const color = inputs[key];
        if (typeof color !== "string" || !STAMP_COLORS.includes(color) || (index && !values[STAMP_COLOR_KEYS[index - 1]])) {
          throw new OrderInputError(`Pilih warna ${index + 1} untuk stempel.`);
        }
        values[key] = color;
        details.push({ label: `Warna ${index + 1}`, value: color });
      }
      continue;
    }
    const entry = inputs[field.key];
    let value: string | boolean;
    if (field.kind === "choice") {
      const options = choiceOptions(field, values);
      if (options.length === 0) continue;
      const text = readSpecText(entry, field.label);
      const selection = catalogKey === SASH_KEY && field.key === "model" ? normalizeSashModel(text) : text;
      if (!selection && field.optional) continue;
      const selected = selection || (options.length === 1 ? options[0] : "");
      if (!options.includes(selected)) throw new OrderInputError(`Pilih ${field.label.toLowerCase()} yang tersedia.`);
      value = selected;
    } else if (field.kind === "check") {
      value = entry === true;
    } else {
      value = readSpecText(entry, field.label);
      if (field.kind === "integer" && value && !readNonnegativeInteger(value)) {
        throw new OrderInputError(`${field.label} harus bilangan bulat positif.`);
      }
      value = normalizeFieldText(catalogKey, field, value);
      if (field.required && !value) throw new OrderInputError(`Isi ${field.label.toLowerCase()}.`);
      if (field.max && Number(value) > field.max) throw new OrderInputError(`${field.label} melebihi batas.`);
      if (!value) continue;
    }
    values[field.key] = value;
    // The pricing flag belongs on the SK only. Shared details also print on the nota.
    if (field.key === "konter") continue;
    details.push({ label: field.label, value: typeof value === "boolean" ? (value ? "Ya" : "Tidak") : value });
  }
  const minimum = minimumQuantity(catalogKey, values);
  if (quantity < minimum) throw new OrderInputError(`${product.name} minimal ${minimum} buku.`);
  const result: JobSpecifications = { values, details };
  if (catalogKey === SASH_KEY) {
    const slots = objectValue(submitted.sash);
    result.sash = Object.fromEntries(SASH_SLOTS.map((slot) => [slot, readSpecText(slots[slot], `Selempang ${slot}`)]));
  }
  if (config.dimensions === "positions") {
    const sizes = Array.isArray(submitted.sizes) ? submitted.sizes as unknown[] : [];
    if (sizes.length > 100) throw new OrderInputError("Maksimal 100 ukuran sablon per item.");
    result.sizes = sizes.flatMap((rawSize): PrintSize[] => {
      const size = objectValue(rawSize);
      const position = PRINT_POSITIONS.find((value) => value === size.position);
      const width = readSpecText(size.width, "Lebar sablon");
      const height = readSpecText(size.height, "Panjang sablon");
      if (!width && !height) return [];
      const unit = readSpecText(size.unit, "Satuan sablon", 12);
      if (!position || !validDimensions(Number(width), Number(height), unit)) {
        throw new OrderInputError("Isi panjang, lebar, dan satuan untuk setiap ukuran sablon.");
      }
      return [{ position, width, height, unit }];
    });
  }
  return result;
}

export async function readInvoice(orderId: number, transaction?: DatabaseQueries) {
  const db = transaction ?? await getDatabase();
  const rows = await db.all<Invoice & { jobId: string | null; price: number }>(`SELECT i.id,
      i.effective_status AS paymentStatus, i.effective_method AS paymentMethod, i.total_amount AS total, i.discount_amount AS discount, i.rounded,
      i.paid_amount + i.excess_paid AS paid, i.created_at AS createdAt, i.updated_at AS updatedAt, item.job_id AS jobId, item.unit_price AS price
    FROM invoice_status i LEFT JOIN invoice_items item ON item.invoice_id = i.id WHERE i.order_id = ?`, orderId);
  if (!rows.length) return null;
  const { jobId, price, ...invoice } = rows[0];
  const prices = new Map<string, number>();
  for (const row of rows) if (row.jobId !== null) prices.set(row.jobId, row.price);
  return { invoice, prices };
}

// The nota and the A5 invoice print the same saved lines and totals.
export async function readInvoiceDocument(id: string) {
  const orderId = await (await getDatabase()).value<number>("SELECT order_id FROM invoice_status WHERE id = ?", id);
  if (!orderId) return null;
  const [result, billing] = await Promise.all([readOrder(orderId), readInvoice(orderId)]);
  if (!result || !billing || billing.invoice.id !== id || result.order.invoiceId !== id) return null;
  const { invoice, prices } = billing;
  const lines = result.jobs.map((job) => {
    const price = prices.get(job.id);
    const quantity = invoiceQuantity(job);
    const total = price === undefined ? undefined : lineTotal(price, quantity, Boolean(invoice.rounded));
    return { job, quantity, unitPrice: quantity === 1 ? total : price, total };
  });
  return { order: result.order, invoice, lines };
}

export async function createOrder(user: SessionUser, customerName: string, phoneNumber: string, key: string, items: WorkItem[]) {
  const db = await getDatabase();
  return db.transaction(async (db) => {
    const existing = await db.value("SELECT id FROM orders WHERE created_by = ? AND request_key = ?", user.id, key) as number | undefined;
    if (existing !== undefined) return existing;

    const now = Date.now();
    const insert = await db.run(`INSERT INTO orders (id, customer_name, phone_number, created_by, created_at, updated_at, request_key)
      VALUES ((SELECT id FROM next_order_id), ?, ?, ?, ?, ?, ?)`,
      customerName, phoneNumber, user.id, now, now, key);
    const orderId = Number(insert.lastInsertRowid);
    const products = new Map((await readOrderProducts(user.role, false, db)).map((product) => [product.id, product]));
    const insertJob = `INSERT INTO jobs (id, order_id, product_type_id, product_option_id, width, height,
      dimension_unit, quantity, production_status, designer_username, created_at, updated_at, has_dimensions, direct_to_print, notes, specifications, sheet_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    const sheetIds = new Map<number, string>();
    const jobStatements = items.flatMap((item, index) => {
      const sequence = String(index + 1).padStart(3, "0");
      const jobId = `SK-${formatOrderNumber(orderId)}-${sequence}`;
      if (!sheetIds.has(item.productTypeId)) sheetIds.set(item.productTypeId, jobId);
      const product = products.get(item.productTypeId);
      if (!product || !canSelectProduct(user.role, product)) throw new OrderInputError(`Jenis pada item ${index + 1} tidak tersedia untuk akun ini.`);
      if (item.optionId !== null && !product.options.some((option) => option.id === item.optionId)) {
        throw new OrderInputError(`Subjenis pada item ${index + 1} tidak tersedia untuk jenis tersebut.`);
      }

      const hasDimensions = productConfig(product)?.dimensions === "standard";
      if (hasDimensions && !validDimensions(item.width, item.height, item.unit)) {
        throw new OrderInputError(`Isi panjang, lebar, dan satuan untuk item ${index + 1}.`);
      }
      const specifications = applyPrintDimensions(product.catalogKey, item, readJobSpecifications(product, item.specifications, item.quantity));
      const direct = product.requiresDesign === 0 || skipsDesign(specifications.values ?? {});
      const status = initialProductionStatus(product.catalogKey, direct, specifications);
      return [
        { sql: insertJob, args: [jobId, orderId, item.productTypeId, item.optionId,
          hasDimensions ? item.width : 1, hasDimensions ? item.height : 1, hasDimensions ? item.unit : "cm",
          item.quantity, status, user.username, now, now, hasDimensions ? 1 : 0, direct ? 1 : 0, item.notes, JSON.stringify(specifications),
          sheetIds.get(item.productTypeId)!] },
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

function readPayment(form: FormData, total: number, current?: Pick<Invoice, "paid" | "paymentMethod">): Payment {
  const status = form.get("paymentStatus");
  const method = form.get("paymentMethod") || null;
  if (typeof status !== "string" || !Object.hasOwn(PAYMENT_STATUS, status)) {
    throw new OrderInputError("Pilih status pembayaran.");
  }
  if (method !== null && (typeof method !== "string" || !Object.hasOwn(PAYMENT_METHOD, method) ||
      (method === "transfer" && current?.paymentMethod !== "transfer"))) {
    throw new OrderInputError("Jenis pembayaran tidak valid.");
  }

  if (status === "hutang" || method === "hutang") {
    if (status !== "hutang" || method !== "hutang") {
      throw new OrderInputError("Pilih Hutang untuk status dan jenis pembayaran.");
    }
    if (current?.paid) throw new OrderInputError("Nota yang sudah menerima pembayaran tidak dapat diubah menjadi Hutang.");
    return { status: "hutang", method: "hutang", paid: 0 };
  }
  if (status === "bon_spesial") {
    // A previous deposit is real income. Keep it when the balance goes on account.
    const paid = current && current.paid < total ? current.paid : 0;
    return { status, paid, method: paid ? current!.paymentMethod : null };
  }
  const paid = status === "dibayar" ? Math.max(total, current?.paid ?? 0) : status === "dp" ? readRupiah(form.get("paidAmount")) : 0;
  if (paid === null || (status === "dp" && (paid === 0 || paid >= total))) {
    throw new OrderInputError("Uang muka harus lebih dari Rp0 dan kurang dari total nota.");
  }
  if (paid > 0 && method === null) throw new OrderInputError("Pilih jenis pembayaran untuk mencatat pembayaran.");

  return { status: status as PaymentStatus, method: method as PaymentMethod | null, paid };
}

export type PendingReturn = { id: string; paid: number; paymentMethod: PaymentMethod | null };

export async function pendingReturn(orderId: number, transaction?: DatabaseQueries) {
  const db = transaction ?? await getDatabase();
  return db.get<PendingReturn>(`SELECT id, paid_amount + excess_paid AS paid, payment_method AS paymentMethod
    FROM invoices WHERE order_id = ? AND voided_at IS NOT NULL AND returned_at IS NULL`, orderId);
}

export function discountedTotal(subtotal: number, discount: number | null) {
  if (!Number.isSafeInteger(subtotal)) throw new OrderInputError("Total nota terlalu besar. Periksa harga satuan.");
  if (discount === null || discount < 0 || discount > subtotal) {
    throw new OrderInputError("Diskon harus antara Rp0 dan subtotal nota.");
  }
  return roundRupiah(subtotal - discount);
}

export function readInvoicePrices(jobs: Pick<Job, "id" | "quantity" | "defaultPrice" | "specifications">[], form: FormData) {
  const items = jobs.map((job) => {
    const standard = form.get(`standard:${job.id}`);
    if (standard !== null && (job.defaultPrice == null || readNonnegativeInteger(standard) !== job.defaultPrice)) {
      throw new OrderInputError(`Harga satuan ${job.id} sudah berubah. Muat ulang sebelum membuat nota.`);
    }
    const price = standard === null ? readRupiah(form.get(`price:${job.id}`)) : job.defaultPrice ?? null;
    if (price === null) throw new OrderInputError(`Masukkan harga satuan dalam rupiah untuk ${job.id}.`);
    return { id: job.id, price, subtotal: lineTotal(price, invoiceQuantity(job)) };
  });
  const subtotal = items.reduce((sum, item) => sum + item.subtotal, 0);
  const discount = readNonnegativeInteger(form.get("discount") ?? "0");
  const total = discountedTotal(subtotal, discount);
  return { items, total, discount: subtotal - total };
}

export async function createInvoice(user: SessionUser, orderId: number, form: FormData) {
  const db = await getDatabase();
  return db.transaction(async (db) => {
    const result = await readOrder(orderId, db, true);
    if (result?.order.invoiceId) throw new OrderInputError("Nota sudah dibuat. Muat ulang halaman untuk melihatnya.");
    if (!result?.jobs.length) throw new OrderInputError("Pesanan belum memiliki surat kerja.");
    const { jobs, order } = result;
    if (readNonnegativeInteger(form.get("orderRevision")) !== order.updatedAt) {
      throw new OrderInputError("Pesanan sudah berubah. Muat ulang sebelum membuat nota.");
    }
    const previous = await pendingReturn(orderId, db);
    if (previous && form.get("returned") !== previous.id) {
      throw new OrderInputError("Konfirmasi pengembalian nota lama dan seluruh pembayaran terlebih dahulu.");
    }

    const { items, total, discount } = readInvoicePrices(jobs, form);
    const payment = readPayment(form, total);
    const now = Math.max(Date.now(), order.updatedAt + 1);
    const revision = previous ? await db.value<number>("SELECT COUNT(*) FROM invoices WHERE order_id = ?", orderId) : 0;
    const invoiceId = `NOTA-${formatOrderNumber(orderId)}${revision ? "-R" + revision : ""}`;
    if (previous) {
      await db.run("UPDATE invoices SET returned_at = ?, returned_by = ? WHERE id = ?", now, user.id, previous.id);
      if (previous.paid) {
        await db.run(`INSERT INTO payment_transactions (invoice_id, actor_id, amount, method, kind, created_at)
          VALUES (?, ?, ?, ?, 'refund', ?)`, previous.id, user.id, -previous.paid, previous.paymentMethod, now);
      }
    }
    await db.batch([
      {
        sql: `INSERT INTO invoices (id, order_id, payment_method, payment_status, total_amount, paid_amount, created_by,
          created_at, updated_at, bon_spesial, hutang, discount_amount, rounded) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        args: [invoiceId, orderId, cashMethod(payment.method), cashStatus(payment.status, payment.paid), total, payment.paid,
          user.id, now, now, Number(payment.status === "bon_spesial"), Number(payment.status === "hutang"), discount],
      },
      ...items.map((item) => ({
        sql: "INSERT INTO invoice_items (invoice_id, job_id, order_id, unit_price) VALUES (?, ?, ?, ?)",
        args: [invoiceId, item.id, orderId, item.price],
      })),
      { sql: "UPDATE orders SET updated_at = ? WHERE id = ?", args: [now, orderId] },
      { sql: "UPDATE jobs SET production_status = 'cetak', updated_at = ? WHERE order_id = ? AND production_status = 'kasir'", args: [now, orderId] },
      ...jobs.filter((job) => job.productionStatus === "kasir").map((job) => insertHistory({
        actorId: user.id, orderId, jobId: job.id, type: "production_status", from: "kasir", to: "cetak", at: now,
      })),
      ...paymentChanges({ invoiceId, actorId: user.id, amount: payment.paid, method: payment.method, at: now }),
      insertHistory({ actorId: user.id, orderId, type: "payment_status", to: payment.status, at: now,
        reason: previous ? `${previous.id} dikembalikan. Pengembalian Rp${previous.paid}. Nota baru ${invoiceId}.` : undefined }),
    ]);
    return { id: invoiceId, revision: now };
  });
}

export async function updatePayment(user: SessionUser, orderId: number, form: FormData) {
  const db = await getDatabase();
  return db.transaction(async (db) => {
    const current = await db.get<Pick<Invoice, "id" | "paymentStatus" | "paymentMethod" | "total" | "paid" | "updatedAt">>(`
      SELECT id, effective_status AS paymentStatus, effective_method AS paymentMethod, total_amount AS total,
        paid_amount + excess_paid AS paid, updated_at AS updatedAt FROM invoice_status WHERE order_id = ?`, orderId);
    if (!current) throw new OrderInputError("Buat nota sebelum memperbarui pembayaran.");
    if (readNonnegativeInteger(form.get("revision")) !== current.updatedAt) {
      throw new OrderInputError("Pembayaran sudah diperbarui. Muat ulang halaman untuk melihat data terkini.");
    }
    const payment = readPayment(form, current.total, current);
    if (payment.status === current.paymentStatus && payment.method === current.paymentMethod && payment.paid === current.paid) {
      return { id: current.id, revision: current.updatedAt };
    }

    const now = Math.max(Date.now(), current.updatedAt + 1);
    await db.batch([
      {
        sql: "UPDATE invoices SET payment_status = ?, payment_method = ?, paid_amount = ?, excess_paid = ?, bon_spesial = ?, hutang = ?, updated_at = ? WHERE id = ?",
        args: [cashStatus(payment.status, payment.paid), cashMethod(payment.method), Math.min(payment.paid, current.total), Math.max(0, payment.paid - current.total),
          Number(payment.status === "bon_spesial"), Number(payment.status === "hutang"), now, current.id],
      },
      { sql: "UPDATE orders SET updated_at = ? WHERE id = ?", args: [now, orderId] },
      ...paymentChanges({ invoiceId: current.id, actorId: user.id, amount: payment.paid - current.paid, method: payment.method, at: now }),
      ...(payment.status === current.paymentStatus ? [] : [
        insertHistory({ actorId: user.id, orderId, type: "payment_status", from: current.paymentStatus, to: payment.status, at: now }),
      ]),
    ]);
    return { id: current.id, revision: now };
  });
}
