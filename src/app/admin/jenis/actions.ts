"use server";

import { revalidatePath } from "next/cache";
import type { AdminResult } from "@/components/admin-form";
import { requireRole } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { formText } from "@/lib/form-values";

function refreshCatalog() {
  revalidatePath("/admin/jenis");
  revalidatePath("/pesanan/baru");
  revalidatePath("/pesanan/[id]", "page");
  revalidatePath("/dashboard/[role]", "page");
  revalidatePath("/nota/[id]/cetak", "page");
  revalidatePath("/sk/[id]/cetak", "page");
}

export async function saveType(id: number | null, form: FormData): Promise<AdminResult> {
  await requireRole("admin");
  const name = formText(form.get("name"));
  if (!name || name.length > 80) return { error: "Isi nama jenis, maksimal 80 karakter." };
  const active = form.has("active") ? 1 : 0;

  const db = getDatabase();
  const result = db.transaction(() => {
    const duplicate = db.prepare("SELECT 1 FROM product_types WHERE name = ? AND id <> ?").get(name, id ?? 0);
    if (duplicate) return { error: "Nama jenis sudah dipakai." };
    if (id === null) {
      db.prepare("INSERT INTO product_types (name, active) VALUES (?, ?)").run(name, active);
    } else if (!db.prepare("UPDATE product_types SET name = ?, active = ? WHERE id = ?").run(name, active, id).changes) {
      return { error: "Jenis tidak ditemukan." };
    }
    return { message: "Jenis disimpan." };
  }).immediate();

  if ("message" in result) refreshCatalog();
  return result;
}

export async function saveOption(typeId: number, id: number | null, form: FormData): Promise<AdminResult> {
  await requireRole("admin");
  const name = formText(form.get("name"));
  if (!name || name.length > 80) return { error: "Isi nama subjenis, maksimal 80 karakter." };
  const active = form.has("active") ? 1 : 0;
  const db = getDatabase();
  const result = db.transaction(() => {
    if (!db.prepare("SELECT 1 FROM product_types WHERE id = ?").get(typeId)) return { error: "Jenis tidak ditemukan." };
    const duplicate = db.prepare("SELECT 1 FROM product_options WHERE product_type_id = ? AND name = ? AND id <> ?")
      .get(typeId, name, id ?? 0);
    if (duplicate) return { error: "Nama subjenis sudah dipakai untuk jenis ini." };
    if (id === null) {
      db.prepare("INSERT INTO product_options (product_type_id, name, active) VALUES (?, ?, ?)").run(typeId, name, active);
    } else if (!db.prepare("UPDATE product_options SET name = ?, active = ? WHERE id = ? AND product_type_id = ?")
      .run(name, active, id, typeId).changes) {
      return { error: "Subjenis tidak ditemukan." };
    }
    return { message: "Subjenis disimpan." };
  }).immediate();

  if ("message" in result) refreshCatalog();
  return result;
}
