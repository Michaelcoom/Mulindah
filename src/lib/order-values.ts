export const PAYMENT_STATUS = {
  belum_bayar: "Belum bayar",
  dp: "DP",
  dibayar: "Lunas",
  bon_spesial: "Bon Spesial",
} as const;

export const PAYMENT_METHOD = {
  tunai: "Tunai",
  qris: "QRIS",
  debit: "Kartu Debit",
  bri: "BRI",
  bni: "BNI",
  bca: "BCA",
  transfer: "Transfer",
} as const;

export function paymentMethods(current?: PaymentMethod | null) {
  return Object.entries(PAYMENT_METHOD).filter(([value]) => value !== "transfer" || current === "transfer");
}

export const PRODUCTION_STATUS = {
  desain: "Desain",
  cetak: "Cetak",
  selesai: "Selesai",
  diambil: "Diambil",
} as const;

export type PaymentStatus = keyof typeof PAYMENT_STATUS;
export type PaymentMethod = keyof typeof PAYMENT_METHOD;
export type ProductionStatus = keyof typeof PRODUCTION_STATUS;

export function isJobId(value: string) {
  return /^SK-[A-Z0-9-]{1,61}$/.test(value);
}

export function isApproved(status: PaymentStatus | null) {
  return status === "dp" || isSettled(status);
}

export function isSettled(status: PaymentStatus | null) {
  return status === "dibayar" || status === "bon_spesial";
}

// SQLite's payment_status tracks the cash portion independently of the Bon flag.
export function cashStatus(status: PaymentStatus, paid: number) {
  return status === "bon_spesial" ? (paid > 0 ? "dp" : "belum_bayar") : status;
}

const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const dimensions = new Intl.NumberFormat("id-ID", { maximumSignificantDigits: 15, useGrouping: false });
const dates = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Singapore" });

export function formatRupiah(value: number) {
  return rupiah.format(value);
}

export function formatSize(width: number, height: number, unit: string) {
  return `${dimensions.format(width)} × ${dimensions.format(height)} ${unit}`;
}

export function formatDate(value: number) {
  return dates.format(value);
}
