import { PAYMENT_STATUS, PRODUCTION_STATUS, type PaymentStatus, type ProductionStatus } from "@/lib/order-values";

const tones = {
  neutral: "bg-[#eeebe6] text-[#5c544a] dark:bg-[#37312a] dark:text-[#cfc5b7]",
  active: "bg-[#fbeccb] text-[#714711] dark:bg-[#45350f] dark:text-[#f6d48a]",
  warning: "bg-[#fbeccb] text-[#714711] dark:bg-[#45350f] dark:text-[#f6d48a]",
  success: "bg-[#dff2e3] text-[#1d5b30] dark:bg-[#1b3d28] dark:text-[#a5e3b8]",
  danger: "bg-[#fde4e1] text-[#97231a] dark:bg-[#4c2320] dark:text-[#ffb8af]",
  design: "bg-[#e1ecfb] text-[#1f4c88] dark:bg-[#1d3557] dark:text-[#b3d2ff]",
  print: "bg-[#ece4fb] text-[#58309a] dark:bg-[#3a2a5c] dark:text-[#d6c3ff]",
  photo: "bg-[#d9f1f1] text-[#145a5d] dark:bg-[#153f41] dark:text-[#a3e2e4]",
};
type Tone = keyof typeof tones;

const productionTones: Record<ProductionStatus, Tone> = {
  desain: "design", kasir: "warning", foto: "photo", cetak: "print", selesai_cetak: "photo", selesai: "success", diambil: "neutral",
};
const paymentTones: Record<PaymentStatus, Tone> = {
  belum_bayar: "danger", dp: "warning", dibayar: "success", bon_spesial: "photo", hutang: "danger",
};

export function StatusBadge({ label, tone = "neutral" }: { label: string; tone?: Tone }) {
  return <span className={`inline-flex rounded-full px-3 py-1 text-sm leading-snug font-semibold ${tones[tone]}`}>{label}</span>;
}

export function ProductionBadge({ status, label }: { status: ProductionStatus; label?: string }) {
  return <StatusBadge label={label ?? PRODUCTION_STATUS[status]} tone={productionTones[status]} />;
}

export function PaymentBadge({ status }: { status: PaymentStatus | null }) {
  if (!status) return <StatusBadge label="Nota belum dibuat" tone="warning" />;
  return <StatusBadge label={PAYMENT_STATUS[status]} tone={paymentTones[status]} />;
}
