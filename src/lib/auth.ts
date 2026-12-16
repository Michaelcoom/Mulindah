import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getDatabase } from "@/lib/db";
import type { Role } from "@/lib/roles";

const SESSION_COOKIE = "mulindah_session";
const SESSION_SECONDS = 12 * 60 * 60;
const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.VERCEL === "1" || process.env.SHOP_SECURE_COOKIE === "1",
  path: "/",
} as const;

export type SessionUser = { id: number; username: string; role: Role };

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!cookie || !/^[a-f0-9]{64}$/.test(cookie)) return null;

  const user = await (await getDatabase()).get(`SELECT u.id, u.username, COALESCE(u.role_override, u.role) AS role
    FROM sessions AS s JOIN users AS u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`, hashToken(cookie), Date.now()) as SessionUser | undefined;

  return user ?? null;
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireRole(...roles: Role[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) notFound();
  return user;
}

export async function startSession(userId: number, passwordHash: string): Promise<Role | null> {
  const jar = await cookies();
  const previous = jar.get(SESSION_COOKIE)?.value;
  const token = randomBytes(32).toString("hex");
  const now = Date.now();
  const db = await getDatabase();

  const role = await db.transaction(async (db) => {
    const currentRole = await db.value<Role>(
      "SELECT COALESCE(role_override, role) FROM users WHERE id = ? AND active = 1 AND password_hash = ?", userId, passwordHash,
    );
    if (!currentRole) return null;
    await db.batch([
      { sql: "DELETE FROM sessions WHERE expires_at <= ? OR token_hash = ?", args: [now, previous ? hashToken(previous) : null] },
      { sql: "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
        args: [hashToken(token), userId, now + SESSION_SECONDS * 1000] },
    ]);
    return currentRole;
  });

  if (role) jar.set(SESSION_COOKIE, token, { ...COOKIE_OPTIONS, maxAge: SESSION_SECONDS });
  return role;
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await (await getDatabase()).run("DELETE FROM sessions WHERE token_hash = ?", hashToken(token));
  jar.set(SESSION_COOKIE, "", { ...COOKIE_OPTIONS, maxAge: 0 });
}
