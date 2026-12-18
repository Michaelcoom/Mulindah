import { catalogProduct } from "@/lib/catalog";

export type StockProduct = { id: number; name: string; catalogKey: string | null };

export function variantField(key: string | null) {
  if (key === "stempel") return "kode";
  if (key === "roll-banner") return "ukuran";
  if (key === "x-banner") return "bahan";
}

export function stockVariants(key: string | null) {
  const field = catalogProduct(key)?.fields?.find((field) => field.key === variantField(key));
  if (field?.kind !== "choice") return [];
  return "by" in field.options ? Object.values(field.options.values).flat() : [...field.options];
}

const quantityFormat = new Intl.NumberFormat("id-ID");

export function parseStock(value: string) {
  return /^\d{1,9}$/.test(value.trim()) ? Number(value) : null;
}

export function formatStock(amount: number, unit = "pcs") {
  return `${quantityFormat.format(amount)} ${unit}`;
}

export const movementNames = {
  awal: "Stok awal",
  masuk: "Stok masuk",
  keluar: "SK selesai",
  koreksi: "Koreksi SK",
  opname: "Ganti stok",
} as const;

export type MovementKind = keyof typeof movementNames;

export function stockStatus(balance: number, minimum: number) {
  if (balance < 0) return "Minus";
  if (!balance) return "Habis";
  return balance <= minimum ? "Menipis" : "Aman";
}
