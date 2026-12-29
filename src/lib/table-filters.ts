import "server-only";

import { getDatabase } from "@/lib/db";
import { PAYMENT_STATUS, PRODUCTION_STATUS } from "@/lib/order-values";
import { IN_PRODUCTION_FILTER, PRINT_QUEUE_FILTER } from "@/lib/production";
import { DAY_MS, readDate, SHOP_OFFSET_MS } from "@/lib/recap-period";

export const PAYMENT_FILTER = { tanpa_nota: "Nota belum dibuat", ...PAYMENT_STATUS };
// Combinations used by the dashboard cards.
export const PAYMENT_GROUPS = {
  lunas_bon: "Lunas atau Bon Spesial", belum_lunas: "Belum lunas", disetujui: "Sudah disetujui", belum_disetujui: "Belum disetujui",
};
const GROUP_SQL: Record<keyof typeof PAYMENT_GROUPS, string> = {
  lunas_bon: "i.effective_status IN ('dibayar', 'bon_spesial')",
  belum_lunas: "(i.effective_status IS NULL OR i.effective_status NOT IN ('dibayar', 'bon_spesial'))",
  disetujui: "i.effective_status IN ('dp', 'dibayar', 'bon_spesial', 'hutang')",
  belum_disetujui: "(i.effective_status IS NULL OR i.effective_status = 'belum_bayar')",
};
// "Cetak" covers both SKs waiting for an operator and SKs being printed.
export const STATUS_FILTER = { ...PRODUCTION_STATUS, cetak: "Antrean cetak", proses: "Sedang diproses" };
export const SORT_FILTER = { terbaru: "Terbaru dulu", terlama: "Terlama dulu" };

export type TableFilters = {
  bayar?: keyof typeof PAYMENT_FILTER | keyof typeof PAYMENT_GROUPS;
  status?: keyof typeof STATUS_FILTER;
  jenis?: string;
  dari?: string;
  sampai?: string;
  urut?: keyof typeof SORT_FILTER;
};
export type FilterParams = { [key in keyof TableFilters]?: string | string[] };

export function readTableFilters(params: FilterParams): TableFilters {
  const option = <T extends object>(options: T, value: unknown) =>
    typeof value === "string" && Object.hasOwn(options, value) ? value as keyof T : undefined;
  const filters: TableFilters = {
    bayar: option({ ...PAYMENT_FILTER, ...PAYMENT_GROUPS }, params.bayar),
    status: option(STATUS_FILTER, params.status),
    jenis: typeof params.jenis === "string" && /^[1-9]\d{0,8}$/.test(params.jenis) ? params.jenis : undefined,
    dari: readDate(params.dari) === undefined ? undefined : String(params.dari),
    sampai: readDate(params.sampai) === undefined ? undefined : String(params.sampai),
    urut: option(SORT_FILTER, params.urut),
  };
  if (filters.dari && filters.sampai && filters.dari > filters.sampai) {
    [filters.dari, filters.sampai] = [filters.sampai, filters.dari];
  }
  return filters;
}

export function filterQuery(filters: TableFilters) {
  return new URLSearchParams(Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1])));
}

type Condition = { sql: string; args: (string | number)[] };
const joined = (parts: Condition[]): Condition =>
  ({ sql: parts.map((part) => ` AND ${part.sql}`).join(""), args: parts.flatMap((part) => part.args) });

// Expects invoice_status as i. Days follow the shop's clock.
export function invoiceAndDateFilter({ bayar, dari, sampai }: TableFilters, createdAt: "j.created_at" | "o.created_at") {
  const parts: Condition[] = [];
  if (bayar === "tanpa_nota") parts.push({ sql: "i.id IS NULL", args: [] });
  else if (bayar && Object.hasOwn(GROUP_SQL, bayar)) parts.push({ sql: GROUP_SQL[bayar as keyof typeof GROUP_SQL], args: [] });
  else if (bayar) parts.push({ sql: "i.effective_status = ?", args: [bayar] });
  if (dari) parts.push({ sql: `${createdAt} >= ?`, args: [Date.parse(dari) - SHOP_OFFSET_MS] });
  if (sampai) parts.push({ sql: `${createdAt} < ?`, args: [Date.parse(sampai) + DAY_MS - SHOP_OFFSET_MS] });
  return joined(parts);
}

// Expects work_sheets as j.
export function sheetFilter({ status, jenis }: TableFilters) {
  const parts: Condition[] = [];
  if (status === "cetak") parts.push({ sql: PRINT_QUEUE_FILTER, args: [] });
  else if (status === "proses") parts.push({ sql: IN_PRODUCTION_FILTER, args: [] });
  else if (status) parts.push({ sql: "j.production_status = ?", args: [status] });
  if (jenis) parts.push({ sql: "j.product_type_id = ?", args: [Number(jenis)] });
  return joined(parts);
}

// Includes inactive products because older SKs can still use them.
export async function readFilterProducts() {
  return (await getDatabase()).all<{ id: number; name: string }>("SELECT id, name FROM product_types ORDER BY name COLLATE NOCASE");
}
