import "server-only";

import { catalogProduct, choiceOptions, editableDropdowns, fieldVisible, PHOTO_KEY, productConfig, rateOptions, type CatalogValues, type ProductRate } from "@/lib/catalog";
import { getDatabase } from "@/lib/db";
import { formText, optionalUnitPrice } from "@/lib/form-values";
import { readNonnegativeInteger, readProductTypes } from "@/lib/orders";

export type Category = { id: number; name: string };
export type CatalogRate = ProductRate & { productId: number };
export type PrintRate = { productId: number; code: string; label: string; unitPrice: number | null };

export async function readCatalogSettings() {
  const db = await getDatabase();
  const [categories, products, rates, printRates] = await Promise.all([
    db.all<Category>("SELECT id, name FROM product_categories ORDER BY name"),
    readProductTypes(true, db, true),
    db.all<Omit<CatalogRate, "conditions"> & { conditions: string }>(
      `SELECT id, product_type_id AS productId, conditions, min_quantity AS minimum, extra, unit_price AS unitPrice
       FROM product_rates ORDER BY id`),
    db.all<PrintRate>("SELECT product_type_id AS productId, code, label, unit_price AS unitPrice FROM print_rates ORDER BY rowid"),
  ]);
  return { categories, products, printRates, rates: rates.map((r): CatalogRate => ({ ...r, conditions: JSON.parse(r.conditions) })) };
}

export async function writePrintRate(productId: number, code: string, form: FormData) {
  const price = optionalUnitPrice(form);
  if ("error" in price) return price;
  const result = await (await getDatabase()).run("UPDATE print_rates SET unit_price = ? WHERE product_type_id = ? AND code = ?",
    price.price, productId, code);
  return result.changes ? { message: "Tarif disimpan." } : { error: "Tarif tidak ditemukan." };
}

export async function writeCategory(id: number | null, form: FormData) {
  const name = formText(form.get("name"));
  if (!name || name.length > 80) return { error: "Isi nama kategori, maksimal 80 karakter." };
  return (await getDatabase()).transaction(async (db) => {
    if (await db.get("SELECT 1 FROM product_categories WHERE name = ? AND id <> ?", name, id ?? 0)) {
      return { error: "Nama kategori sudah dipakai." };
    }
    if (id === null) await db.run("INSERT INTO product_categories (name) VALUES (?)", name);
    else if (!(await db.run("UPDATE product_categories SET name = ? WHERE id = ?", name, id)).changes) {
      return { error: "Kategori tidak ditemukan." };
    }
    return { message: "Kategori disimpan." };
  });
}

function parseChoices(form: FormData) {
  return formText(form.get("choices")).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

function validChoices(choices: string[]) {
  return choices.every((s) => s.length <= 80) && new Set(choices.map((s) => s.toLowerCase())).size === choices.length;
}

export async function writeChoices(productId: number, key: string, form: FormData) {
  const additions = parseChoices(form);
  return (await getDatabase()).transaction(async (db) => {
    const catalogKey = await db.value<string>("SELECT catalog_key FROM product_types WHERE id = ?", productId);
    const field = editableDropdowns(catalogKey ?? null).find((f) => f.key === key);
    if (!field) return { error: "Dropdown tidak tersedia." };
    const choices = [...field.options, ...additions];
    if (!validChoices(choices)) return { error: "Gunakan pilihan baru yang berbeda, maksimal 80 karakter per pilihan." };
    const used = await db.values<string>(`SELECT json_extract(conditions, ?) FROM product_rates
      WHERE product_type_id = ? AND unit_price IS NOT NULL AND json_type(conditions, ?) IS NOT NULL`, "$." + key, productId, "$." + key);
    if (used.some((value) => !choices.includes(value))) return { error: "Ubah atau kosongkan harga terkait sebelum menghapus pilihan." };
    await db.run("UPDATE product_types SET choice_additions = json_set(choice_additions, ?, json(?)) WHERE id = ?",
      "$." + key, JSON.stringify(additions), productId);
    return { message: "Pilihan disimpan." };
  });
}

export async function writeField(productId: number, id: number | null, form: FormData) {
  const label = formText(form.get("label"));
  const kind = form.get("kind");
  const active = Number(form.has("active"));
  if (!label || label.length > 80 || (kind !== "check" && kind !== "choice")) {
    return { error: "Isi nama kolom dan pilih jenis isian." };
  }
  const choices = kind === "check" ? null : parseChoices(form);
  if (choices && (!choices.length || !validChoices(choices))) {
    return { error: "Isi pilihan yang berbeda, satu per baris, maksimal 80 karakter per pilihan." };
  }
  return (await getDatabase()).transaction(async (db) => {
    const product = await db.get<{ key: string | null }>("SELECT catalog_key AS key FROM product_types WHERE id = ?", productId);
    if (!product || product.key === PHOTO_KEY) return { error: "Jenis tidak tersedia." };
    if (catalogProduct(product.key)?.fields?.some((f) => f.label.toLowerCase() === label.toLowerCase()) ||
      await db.get("SELECT 1 FROM product_fields WHERE product_type_id = ? AND label = ? AND id <> ?", productId, label, id ?? 0)) {
      return { error: "Nama kolom sudah dipakai pada jenis ini." };
    }
    const options = choices && JSON.stringify(choices);
    if (id === null) {
      await db.run("INSERT INTO product_fields (product_type_id, label, choices, active) VALUES (?, ?, ?, ?)", productId, label, options, active);
    } else {
      const linked = await db.values<string>("SELECT conditions FROM product_rates WHERE product_type_id = ? AND unit_price IS NOT NULL", productId);
      for (const row of linked) {
        const value = JSON.parse(row)[`custom-${id}`];
        if (value !== undefined && (choices ? !choices.includes(value) : typeof value !== "boolean")) {
          return { error: "Pilihan masih dipakai dalam aturan harga. Ubah atau kosongkan harga terkait terlebih dahulu." };
        }
      }
      if (!(await db.run("UPDATE product_fields SET label = ?, choices = ?, active = ? WHERE product_type_id = ? AND id = ?",
        label, options, active, productId, id)).changes) return { error: "Kolom tidak ditemukan." };
    }
    return { message: "Kolom disimpan. Atur harga tiap pilihan di bagian Harga berdasarkan pilihan." };
  });
}

export async function writeRate(productId: number, id: number | null, form: FormData) {
  const minimum = readNonnegativeInteger(form.get("minimum"));
  const extra = Number(form.get("pricing") === "extra");
  const price = optionalUnitPrice(form);
  if ("error" in price) return price;
  if (!minimum) return { error: "Jumlah minimum harus bilangan bulat positif." };
  return (await getDatabase()).transaction(async (db) => {
    const product = (await readProductTypes(true, db)).find((p) => p.id === productId);
    if (!product || product.catalogKey === PHOTO_KEY) return { error: "Jenis tidak tersedia." };
    const fields = productConfig(product)!.fields;
    const conditions: CatalogValues = {};
    for (const [name, input] of form) {
      if (!name.startsWith("match:") || !formText(input)) continue;
      const field = fields.find((f) => f.key === name.slice(6));
      if (!field || field.kind === "stampColors") return { error: "Kolom sudah berubah. Muat ulang halaman." };
      const value = formText(input);
      const options = rateOptions(field);
      if (value.length > 160 || (options && !options.includes(value)) ||
          (field.kind === "integer" && (!readNonnegativeInteger(value) || (field.max && Number(value) > field.max)))) {
        return { error: `Periksa pilihan ${field.label}.` };
      }
      conditions[field.key] = field.kind === "check" ? value === "true" : field.kind === "integer" ? String(Number(value)) : value;
    }
    for (const field of fields) {
      if (!(field.key in conditions)) continue;
      const checkOptions = field.kind === "choice" && (!("by" in field.options) || field.options.by in conditions);
      if ((field.when && field.when.key in conditions && !fieldVisible(field, conditions)) ||
        (checkOptions && !choiceOptions(field, conditions).includes(String(conditions[field.key])))) {
        return { error: `Pilihan ${field.label} tidak sesuai dengan pilihan lainnya.` };
      }
    }
    const keys = Object.keys(conditions).sort();
    if (!keys.length && minimum === 1) return { error: "Pilih kondisi harga atau isi jumlah minimum lebih dari satu." };
    const json = JSON.stringify(conditions, keys);
    if (await db.get(`SELECT 1 FROM product_rates WHERE product_type_id = ? AND conditions = ? AND min_quantity = ?
      AND extra = ? AND id <> ?`, productId, json, minimum, extra, id ?? 0)) {
      return { error: "Aturan untuk pilihan dan jumlah ini sudah ada. Edit harga yang ada." };
    }
    if (id === null) {
      await db.run("INSERT INTO product_rates (product_type_id, conditions, min_quantity, extra, unit_price) VALUES (?, ?, ?, ?, ?)",
        productId, json, minimum, extra, price.price);
    } else if (!(await db.run(`UPDATE product_rates SET conditions = ?, min_quantity = ?, extra = ?, unit_price = ?
      WHERE product_type_id = ? AND id = ?`, json, minimum, extra, price.price, productId, id)).changes) {
      return { error: "Harga tidak ditemukan." };
    }
    return { message: "Aturan harga disimpan." };
  });
}
