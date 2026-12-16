"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { AdminResult } from "@/components/admin-form";
import { requireRole } from "@/lib/auth";
import { getDatabase, type DatabaseQueries } from "@/lib/db";
import { formText } from "@/lib/form-values";
import { hashPassword, isUsername, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/password";
import { isRole, type Role } from "@/lib/roles";

const passwordError = "Gunakan kata sandi sepanjang 8–128 karakter.";

function validPassword(value: FormDataEntryValue | null): value is string {
  return typeof value === "string" && value.length >= MIN_PASSWORD_LENGTH &&
    value.length <= MAX_PASSWORD_LENGTH && Boolean(value.trim());
}

function readActiveAdmin(db: DatabaseQueries, id: number) {
  return db.value<number>("SELECT 1 FROM users WHERE id = ? AND role = 'admin' AND active = 1", id);
}

export async function addUser(form: FormData): Promise<AdminResult> {
  const admin = await requireRole("admin");
  const username = formText(form.get("username")).toLowerCase();
  const role = formText(form.get("role"));
  const password = form.get("password");
  if (!isUsername(username)) return { error: "Nama pengguna dapat memuat huruf, angka, titik, garis bawah, atau tanda hubung." };
  if (!isRole(role)) return { error: "Pilih peran yang valid." };
  if (!validPassword(password)) return { error: passwordError };
  const hash = await hashPassword(password);

  const db = await getDatabase();
  const result = await db.transaction(async (db) => {
    if (!await readActiveAdmin(db, admin.id)) return { error: "Akses admin sudah berubah." };
    const now = Date.now();
    const photographer = role === "photographer";
    const inserted = await db.run(`INSERT INTO users (username, password_hash, role, role_override, created_at, updated_at)
      VALUES (?,?,?,?,?,?) ON CONFLICT(username) DO NOTHING`, username, hash, photographer ? "designer" : role, photographer ? role : null, now, now);
    return inserted.changes ? { message: "Pengguna ditambahkan." } : { error: "Nama pengguna sudah dipakai." };
  });
  if ("message" in result) revalidatePath("/admin/pengguna");
  return result;
}

export async function saveUserAccess(id: number, form: FormData): Promise<AdminResult> {
  const admin = await requireRole("admin");
  const role = formText(form.get("role"));
  const active = formText(form.get("active"));
  if (!isRole(role) || (active !== "0" && active !== "1")) return { error: "Pilih peran dan status akun yang valid." };

  const db = await getDatabase();
  const outcome = await db.transaction(async (db) => {
    if (!await readActiveAdmin(db, admin.id)) return { error: "Akses admin sudah berubah." };
    const user = await db.get<{ role: Role; active: number }>("SELECT COALESCE(role_override, role) AS role, active FROM users WHERE id = ?", id);
    if (!user) return { error: "Pengguna tidak ditemukan." };
    if (user.role === role && user.active === Number(active)) return { changed: false };
    if (user.role === "admin" && user.active === 1 && (role !== "admin" || active !== "1") &&
      !await db.get("SELECT 1 FROM users WHERE role = 'admin' AND active = 1 AND id <> ?", id)) {
      return { error: "Aktifkan akun admin lain sebelum mengubah akses akun ini." };
    }

    const photographer = role === "photographer";
    await db.run("UPDATE users SET role = ?, role_override = ?, active = ?, updated_at = ? WHERE id = ?",
      photographer ? "designer" : role, photographer ? role : null, Number(active), Date.now(), id);
    await db.run("DELETE FROM sessions WHERE user_id = ?", id);
    return { changed: true };
  });

  if (outcome.error) return { error: outcome.error };
  if (outcome.changed && admin.id === id) redirect("/login");
  revalidatePath("/admin/pengguna");
  return { message: "Akses pengguna disimpan." };
}

export async function resetUserPassword(id: number, form: FormData): Promise<AdminResult> {
  const admin = await requireRole("admin");
  const password = form.get("password");
  if (!validPassword(password)) return { error: passwordError };
  const hash = await hashPassword(password);
  const db = await getDatabase();
  const result = await db.transaction(async (db) => {
    if (!await readActiveAdmin(db, admin.id)) return { error: "Akses admin sudah berubah." };
    const updated = await db.run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", hash, Date.now(), id);
    if (!updated.changes) return { error: "Pengguna tidak ditemukan." };
    await db.run("DELETE FROM sessions WHERE user_id = ?", id);
    return { message: "Kata sandi diubah. Pengguna perlu masuk lagi." };
  });

  if ("message" in result && admin.id === id) redirect("/login");
  return result;
}
