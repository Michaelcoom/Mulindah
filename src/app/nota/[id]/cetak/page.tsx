import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Receipt, ReceiptRow } from "@/components/receipt";
import { ReceiptQr } from "@/components/receipt-qr";
import { requireRole } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { formatDate, formatRupiah, formatSize, lineTotal, PAYMENT_METHOD, PAYMENT_STATUS } from "@/lib/order-values";
import { formatOrderNumber, readInvoice, readOrder } from "@/lib/orders";
import { invoiceQuantity } from "@/lib/photo";

export const metadata: Metadata = { title: "Cetak nota" };

export default async function PrintInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("admin", "kasir");
  const { id } = await params;
  const orderId = await (await getDatabase()).value("SELECT order_id FROM invoice_status WHERE id = ?", id) as number | undefined;
  if (!orderId) notFound();
  const [result, billing] = await Promise.all([readOrder(orderId), readInvoice(orderId)]);
  if (!result || !billing || billing.invoice.id !== id || result.order.invoiceId !== id) notFound();
  const { invoice, prices } = billing;

  return (
    <Receipt kind="nota" id={invoice.id} orderId={orderId}>
      <dl className="receipt-section" data-invoice-revision={invoice.updatedAt}>
        <ReceiptRow label="Pesanan">{formatOrderNumber(orderId)}</ReceiptRow>
        <ReceiptRow label="Pelanggan">{result.order.customerName}</ReceiptRow>
        {result.order.phoneNumber && <ReceiptRow label="No. HP">{result.order.phoneNumber}</ReceiptRow>}
        <ReceiptRow label="Tanggal">{formatDate(invoice.createdAt)}</ReceiptRow>
      </dl>
      <ul className="receipt-section receipt-items" aria-label="Item nota">
        {result.jobs.map((job) => {
          const price = prices.get(job.id);
          const quantity = invoiceQuantity(job);
          const total = price === undefined ? undefined : lineTotal(price, quantity, Boolean(invoice.rounded));
          const unitPrice = quantity === 1 ? total : price;
          return (
            <li key={job.id}>
              <p className="font-bold">{job.product}{job.option && ` · ${job.option}`}</p>
              {job.hasDimensions === 1 && <p>{formatSize(job.width, job.height, job.unit)}</p>}
              {(job.specifications.details ?? []).map(({ label, value }) => <p key={label}>{label} {value}</p>)}
              <div className="receipt-row">
                <span>{job.specifications.piecesPerWidth ? `${job.quantity} buah · ${quantity} bentang`
                  : quantity !== job.quantity ? `${job.quantity} lembar` : `${quantity} × ${unitPrice === undefined ? "—" : formatRupiah(unitPrice)}`}</span>
                <strong>{total === undefined ? "—" : formatRupiah(total)}</strong>
              </div>
            </li>
          );
        })}
      </ul>
      <dl className="receipt-section">
        {invoice.discount > 0 && <>
          <ReceiptRow label="Subtotal">{formatRupiah(invoice.total + invoice.discount)}</ReceiptRow>
          <ReceiptRow label="Diskon">−{formatRupiah(invoice.discount)}</ReceiptRow>
        </>}
        <ReceiptRow label="Total"><strong>{formatRupiah(invoice.total)}</strong></ReceiptRow>
        <ReceiptRow label={invoice.paymentStatus === "dp" ? "Uang muka (DP)" : "Dibayar"}>{formatRupiah(invoice.paid)}</ReceiptRow>
        {invoice.paymentStatus === "bon_spesial" && <ReceiptRow label="Bon Spesial">{formatRupiah(invoice.total - invoice.paid)}</ReceiptRow>}
        <ReceiptRow label="Sisa pembayaran"><strong>{formatRupiah(invoice.paymentStatus === "bon_spesial" ? 0 : Math.max(0, invoice.total - invoice.paid))}</strong></ReceiptRow>
        {invoice.paid > invoice.total && <ReceiptRow label="Kelebihan pembayaran">{formatRupiah(invoice.paid - invoice.total)}</ReceiptRow>}
        <ReceiptRow label="Jenis pembayaran">{invoice.paymentMethod ? PAYMENT_METHOD[invoice.paymentMethod] : "—"}</ReceiptRow>
        <ReceiptRow label="Status">{PAYMENT_STATUS[invoice.paymentStatus]}</ReceiptRow>
      </dl>
      <div className="receipt-section receipt-qr-list">
        <ReceiptQr jobId={invoice.id} showId />
      </div>
    </Receipt>
  );
}
