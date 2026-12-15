import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Receipt, ReceiptRow } from "@/components/receipt";
import { ReceiptQr } from "@/components/receipt-qr";
import { requireRole } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { formatSize, PRODUCTION_STATUS } from "@/lib/order-values";
import { readOrder } from "@/lib/orders";

export const metadata: Metadata = { title: "Cetak SK" };

export default async function PrintJobPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ cetakan?: string | string[] }>;
}) {
  const user = await requireRole("admin", "kasir", "cetak");
  const { id } = await params;
  const db = getDatabase();
  let operatorPrint: { id: number; name: string; opened: boolean } | undefined;
  if (user.role === "cetak") {
    const { cetakan } = await searchParams;
    const printId = typeof cetakan === "string" ? Number(cetakan) : 0;
    if (!Number.isSafeInteger(printId) || printId < 1) notFound();
    const entry = db.prepare(`SELECT entered_name AS name, print_opened_at AS openedAt FROM history
      WHERE id = ? AND job_id = ? AND actor_id = ? AND event_type = 'print_sk' AND entered_name IS NOT NULL`)
      .get(printId, id, user.id) as { name: string; openedAt: number | null } | undefined;
    if (!entry) notFound();
    operatorPrint = { id: printId, name: entry.name, opened: entry.openedAt !== null };
  }
  const orderId = db.prepare("SELECT order_id FROM jobs WHERE id = ?").pluck().get(id) as number | undefined;
  if (!orderId) notFound();
  const result = readOrder(orderId);
  const job = result?.jobs.find((entry) => entry.id === id);
  if (!result || !job) notFound();
  const { order } = result;

  return (
    <Receipt kind="sk" id={job.id} orderId={order.id} operatorPrint={operatorPrint}>
      <dl className="receipt-section">
        <ReceiptRow label="Pelanggan">{order.customerName}</ReceiptRow>
        <ReceiptRow label="No. HP">{order.phoneNumber}</ReceiptRow>
        <ReceiptRow label="Nota">{order.invoiceId ?? "—"}</ReceiptRow>
      </dl>
      <dl className="receipt-section">
        <ReceiptRow label="Jenis"><strong>{job.product}{job.option && ` · ${job.option}`}</strong></ReceiptRow>
        <ReceiptRow label="Ukuran">{formatSize(job.width, job.height, job.unit)}</ReceiptRow>
        <ReceiptRow label="Jumlah">{job.quantity}</ReceiptRow>
        <ReceiptRow label="Produksi">{PRODUCTION_STATUS[job.productionStatus]}</ReceiptRow>
      </dl>
      <dl className="receipt-section">
        <ReceiptRow label="Designer">{job.designerUsername}</ReceiptRow>
        <ReceiptRow label="Dicetak oleh">{operatorPrint?.name ?? job.printedBy ?? "—"}</ReceiptRow>
      </dl>
      <div className="receipt-section receipt-qr-list">
        <ReceiptQr jobId={job.id} />
      </div>
    </Receipt>
  );
}
