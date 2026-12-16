import { isSettled, PAYMENT_STATUS, type PaymentStatus } from "@/lib/order-values";

const tones = {
  neutral: "bg-surface text-muted",
  active: "bg-[#f5e4b9] text-[#714711]",
  success: "bg-[#e9efe0] text-[#3c572d]",
  warning: "bg-[#fae5bf] text-[#783c0c]",
};

export function StatusBadge({ label, tone = "neutral" }: { label: string; tone?: keyof typeof tones }) {
  return <span className={`inline-flex rounded-md px-2.5 py-1 text-sm leading-snug font-semibold ${tones[tone]}`}>{label}</span>;
}

export function PaymentBadge({ status }: { status: PaymentStatus | null }) {
  if (!status) return <StatusBadge label="Nota belum dibuat" />;
  return <StatusBadge label={PAYMENT_STATUS[status]} tone={isSettled(status) ? "success" : "warning"} />;
}
