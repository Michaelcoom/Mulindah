"use server";

import { revalidatePath } from "next/cache";
import type { AdminResult } from "@/components/admin-form";
import { requireRole } from "@/lib/auth";
import { writeCategory, writeChoices, writeField, writePrintRate, writeRate } from "@/lib/catalog-admin";
import { readNonnegativeInteger } from "@/lib/orders";
import { getDatabase } from "@/lib/db";
import { formText, optionalUnitPrice } from "@/lib/form-values";

function refreshCatalog() {
  revalidatePath("/admin/jenis");
  revalidatePath("/pesanan/baru");
  revalidatePath("/pesanan/[id]/edit", "page");
  revalidatePath("/admin/pesanan/[id]", "page");
  revalidatePath("/stok");
  revalidatePath("/pesanan/[id]", "page");
  revalidatePath("/dashboard/[role]", "page");
  revalidatePath("/nota/[id]/cetak", "page");
  revalidatePath("/sk/[id]/cetak", "page");
}

export async function saveType(id: number | null, form: FormData): Promise<AdminResult> {
  await requireRole("admin");
  const name = formText(form.get("name"));
  if (!name || name.length > 80) return { error: "Isi nama jenis, maksimal 80 karakter." };
  const price = optionalUnitPrice(form);
  if ("error" in price) return price;
  const active = form.has("active") ? 1 : 0;
  const category = readNonnegativeInteger(form.get("category"));
  const dimensions = Number(form.has("dimensions"));

  const db = await getDatabase();
  const result = await db.transaction(async (db) => {
    if (!category || !await db.get("SELECT 1 FROM product_categories WHERE id = ?", category)) {
      return { error: "Pilih kategori yang tersedia." };
    }
    const duplicate = await db.get("SELECT 1 FROM product_types WHERE name = ? AND id <> ?", name, id ?? 0);
    if (duplicate) return { error: "Nama jenis sudah dipakai." };
    if (id === null) {
      await db.run("INSERT INTO product_types (name, active, unit_price, category_id, use_dimensions) VALUES (?, ?, ?, ?, ?)",
        name, active, price.price, category, dimensions);
    } else if (!(await db.run(`UPDATE product_types SET name = ?, active = ?, unit_price = ?, category_id = ?,
      use_dimensions = CASE WHEN catalog_key IS NULL THEN ? ELSE use_dimensions END WHERE id = ?`,
      name, active, price.price, category, dimensions, id)).changes) {
      return { error: "Jenis tidak ditemukan." };
    }
    return { message: "Jenis disimpan." };
  });

  if ("message" in result) refreshCatalog();
  return result;
}

export async function saveOption(typeId: number, id: number | null, form: FormData): Promise<AdminResult> {
  await requireRole("admin");
  const name = formText(form.get("name"));
  if (!name || name.length > 80) return { error: "Isi nama subjenis, maksimal 80 karakter." };
  const price = optionalUnitPrice(form);
  if ("error" in price) return price;
  const active = form.has("active") ? 1 : 0;
  const db = await getDatabase();
  const result = await db.transaction(async (db) => {
    if (!await db.get("SELECT 1 FROM product_types WHERE id = ?", typeId)) return { error: "Jenis tidak ditemukan." };
    const duplicate = await db.get("SELECT 1 FROM product_options WHERE product_type_id = ? AND name = ? AND id <> ?", typeId, name, id ?? 0);
    if (duplicate) return { error: "Nama subjenis sudah dipakai untuk jenis ini." };
    if (id === null) {
      await db.run("INSERT INTO product_options (product_type_id, name, active, unit_price) VALUES (?, ?, ?, ?)", typeId, name, active, price.price);
    } else if (!(await db.run("UPDATE product_options SET name = ?, active = ?, unit_price = ? WHERE id = ? AND product_type_id = ?",
      name, active, price.price, id, typeId)).changes) {
      return { error: "Subjenis tidak ditemukan." };
    }
    return { message: "Subjenis disimpan." };
  });

  if ("message" in result) refreshCatalog();
  return result;
}

export async function saveCategory(id: number | null, form: FormData): Promise<AdminResult> {
  await requireRole("admin");
  const result = await writeCategory(id, form);
  if ("message" in result) refreshCatalog();
  return result;
}

export async function saveField(productId: number, id: number | null, form: FormData): Promise<AdminResult> {
  await requireRole("admin");
  const result = await writeField(productId, id, form);
  if ("message" in result) refreshCatalog();
  return result;
}

export async function saveRate(productId: number, id: number | null, form: FormData): Promise<AdminResult> {
  await requireRole("admin");
  const result = await writeRate(productId, id, form);
  if ("message" in result) refreshCatalog();
  return result;
}

export async function savePrintRate(productId: number, code: string, form: FormData): Promise<AdminResult> {
  await requireRole("admin");
  const result = await writePrintRate(productId, code, form);
  if ("message" in result) refreshCatalog();
  return result;
}

export async function saveChoices(productId: number, key: string, form: FormData): Promise<AdminResult> {
  await requireRole("admin");
  const result = await writeChoices(productId, key, form);
  if ("message" in result) refreshCatalog();
  return result;
}
