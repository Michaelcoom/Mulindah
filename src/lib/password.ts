import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const deriveKey = promisify(scrypt);
const KEY_BYTES = 64;

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export function isUsername(value: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{0,47}$/i.test(value);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const key = (await deriveKey(password, salt, KEY_BYTES)) as Buffer;
  return `${salt}:${key.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash?: string): Promise<boolean> {
  const [salt = "0".repeat(32), hash = "0".repeat(KEY_BYTES * 2)] = storedHash?.split(":") ?? [];
  const expected = Buffer.from(hash, "hex");
  const actual = (await deriveKey(password, salt, KEY_BYTES)) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual) && Boolean(storedHash);
}
