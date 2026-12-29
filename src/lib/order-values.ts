export const PAYMENT_STATUS = {
  belum_bayar: "Belum bayar",
  dp: "DP",
  dibayar: "Lunas",
  bon_spesial: "Bon Spesial",
  hutang: "Hutang",
} as const;

export const PAYMENT_METHOD = {
  tunai: "Tunai",
  qris: "QRIS",
  debit: "Kartu Debit",
  bri: "BRI",
  bni: "BNI",
  bca: "BCA",
  hutang: "Hutang",
  transfer: "Transfer",
} as const;

export function paymentMethods(current?: PaymentMethod | null) {
  return Object.entries(PAYMENT_METHOD).filter(([value]) => value !== "transfer" || current === "transfer");
}

export const PRODUCTION_STATUS = {
  desain: "Desain",
  kasir: "Menunggu nota",
  foto: "Diproses Foto",
  cetak: "Cetak",
  selesai_cetak: "Selesai cetak",
  selesai: "Siap diambil",
  diambil: "Diambil",
} as const;

export type PaymentStatus = keyof typeof PAYMENT_STATUS;
export type PaymentMethod = keyof typeof PAYMENT_METHOD;
export type ProductionStatus = keyof typeof PRODUCTION_STATUS;

export function isJobId(value: string) {
  return /^SK-[A-Z0-9-]{1,61}$/.test(value);
}

export function isInvoiceId(value: string) {
  return /^NOTA-[A-Z0-9-]{1,59}$/.test(value);
}

export function isApproved(status: PaymentStatus | null) {
  return status === "dp" || status === "hutang" || isSettled(status);
}

export function isSettled(status: PaymentStatus | null) {
  return status === "dibayar" || status === "bon_spesial";
}

// Only real payments are stored in the cash status and method columns.
export function cashStatus(status: PaymentStatus, paid: number) {
  if (status === "hutang") return "belum_bayar";
  return status === "bon_spesial" ? (paid > 0 ? "dp" : "belum_bayar") : status;
}

export function cashMethod(method: PaymentMethod | null) {
  return method === "hutang" ? null : method;
}

const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const dimensions = new Intl.NumberFormat("id-ID", { maximumSignificantDigits: 15, useGrouping: false });
const dates = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Singapore" });
const longDates = new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "Asia/Singapore" });

export function formatRupiah(value: number) {
  return rupiah.format(value);
}

// Totals use whole thousands. A small charge stays at Rp1,000 instead of becoming free.
export function roundRupiah(value: number) {
  return value > 0 ? Math.max(1000, Math.round(value / 1000) * 1000) : value;
}

export function lineTotal(price: number, quantity: number, rounded = true) {
  const total = price * quantity;
  return rounded ? roundRupiah(total) : total;
}

export function formatSize(width: number, height: number, unit: string) {
  return `${dimensions.format(width)} × ${dimensions.format(height)} ${unit}`;
}

export function formatDate(value: number) {
  return dates.format(value);
}

export function formatLongDate(value: number) {
  return longDates.format(value);
}
