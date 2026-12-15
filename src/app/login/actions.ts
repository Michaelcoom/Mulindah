"use server";

import { redirect } from "next/navigation";
import { endSession, startSession } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { isUsername, MAX_PASSWORD_LENGTH, verifyPassword } from "@/lib/password";

export type LoginState = { error: string | null };

export async function login(_state: LoginState, formData: FormData): Promise<LoginState> {
  const rawUsername = formData.get("username");
  const username = typeof rawUsername === "string" ? rawUsername.trim().toLowerCase() : "";
  const password = formData.get("password");
  const error = "Nama pengguna atau kata sandi salah.";

  if (!isUsername(username) || typeof password !== "string" || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    return { error };
  }

  const user = await (await getDatabase()).get("SELECT id, password_hash FROM users WHERE username = ? AND active = 1", username) as { id: number; password_hash: string } | undefined;
  const valid = await verifyPassword(password, user?.password_hash);
  if (!user || !valid) return { error };

  const role = await startSession(user.id, user.password_hash);
  if (!role) return { error };
  redirect(`/dashboard/${role}`);
}

export async function logout(): Promise<void> {
  await endSession();
  redirect("/login");
}
