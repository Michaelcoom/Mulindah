"use server";

import { redirect } from "next/navigation";
import { endSession, startSession } from "@/lib/auth";
import { DatabaseSetupError, getDatabase } from "@/lib/db";
import { isUsername, MAX_PASSWORD_LENGTH, verifyPassword } from "@/lib/password";
import { roleHome } from "@/lib/roles";

export type LoginState = { error: string | null };

const setupMessages = {
  configuration: "Konfigurasi database belum lengkap. Hubungi admin.",
  connection: "Koneksi ke database gagal. Hubungi admin.",
  "schema-version": "Versi struktur database tidak dapat diperiksa atau disimpan. Hubungi admin.",
  "schema-files": "Berkas migrasi database tidak tersedia di server. Hubungi admin.",
  "schema-write": "Database menolak perubahan struktur. Periksa izin tulis token Turso.",
  schema: "Struktur database belum siap. Hubungi admin.",
  admin: "Pengaturan akun admin gagal. Hubungi admin.",
};

export async function login(_state: LoginState, formData: FormData): Promise<LoginState> {
  const rawUsername = formData.get("username");
  const username = typeof rawUsername === "string" ? rawUsername.trim().toLowerCase() : "";
  const password = formData.get("password");
  const error = "Nama pengguna atau kata sandi salah.";

  if (!isUsername(username) || typeof password !== "string" || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    return { error };
  }

  let role: Awaited<ReturnType<typeof startSession>>;
  try {
    const db = await getDatabase();
    const user = await db.get<{ id: number; password_hash: string }>(
      "SELECT id, password_hash FROM users WHERE username = ? AND active = 1", username,
    );
    const valid = await verifyPassword(password, user?.password_hash);
    if (!user || !valid) return { error };

    role = await startSession(user.id, user.password_hash);
  } catch (cause) {
    console.error("Mulindah login failed", cause);
    return { error: cause instanceof DatabaseSetupError ? setupMessages[cause.stage] : "Masuk gagal karena ada masalah pada server. Coba lagi." };
  }
  if (!role) return { error };
  redirect(roleHome(role));
}

export async function logout(): Promise<void> {
  await endSession();
  redirect("/login");
}
