import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { ReceiptQr } from "@/components/receipt-qr";
import { requireRole } from "@/lib/auth";
import { formatLongDate, formatRupiah, formatSize } from "@/lib/order-values";
import { readInvoiceDocument } from "@/lib/orders";
import { SHOP } from "@/lib/shop";

export const metadata: Metadata = { title: "Cetak invoice" };

export default async function PrintA5InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("admin", "kasir");
  const document = await readInvoiceDocument((await params).id);
  if (!document) notFound();
  const { order, invoice, lines } = document;

  return (
    <main className="invoice-preview">
      <div className="receipt-controls flex flex-wrap items-center justify-between gap-3">
        <Link href={`/pesanan/${order.id}`} className="action-secondary">Detail pesanan</Link>
        <PrintButton kind="invoice" id={invoice.id} />
      </div>
      <article className="invoice-sheet" aria-label={`Invoice ${invoice.id}`} data-invoice-revision={invoice.updatedAt}>
        <header className="invoice-header">
          <img src="/logo-gold.png" alt="Mulindah" width={1000} height={553} />
          <p>{SHOP.address}</p>
          <p>Telp. {SHOP.phone} / email: {SHOP.email}</p>
        </header>
        <div className="invoice-recipient">
          <div>
            <p><strong>Kepada:</strong></p>
            <p><strong>{order.customerName}</strong></p>
            {order.phoneNumber && <p>{order.phoneNumber}</p>}
          </div>
          <div>
            <p><strong>{formatLongDate(invoice.createdAt)}</strong></p>
            <p>{invoice.id}</p>
          </div>
        </div>
        <h1>INVOICE</h1>
        <table className="invoice-items">
          <thead>
            <tr><th scope="col">Item</th><th scope="col">Quantity</th><th scope="col">Unit Price</th><th scope="col">Total</th></tr>
          </thead>
          <tbody>
            {lines.map(({ job, quantity, unitPrice, total }) => {
              const description = [
                ...(job.hasDimensions ? [formatSize(job.width, job.height, job.unit)] : []),
                ...(job.specifications.details ?? []).map(({ label, value }) => `${label} ${value}`),
                // These lines are billed by material length or as one combined price.
                ...(quantity !== job.quantity ? [`${job.quantity} ${job.specifications.piecesPerWidth ? "buah" : "lembar"}`] : []),
              ].join(" · ");
              return (
                <tr key={job.id}>
                  <td>
                    {job.product}{job.option && ` · ${job.option}`}
                    {description && <small>{description}</small>}
                  </td>
                  <td>{quantity}{job.specifications.piecesPerWidth && " bentang"}</td>
                  <td>{unitPrice === undefined ? "—" : formatRupiah(unitPrice)}</td>
                  <td>{total === undefined ? "—" : formatRupiah(total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <dl className="invoice-totals">
          {invoice.discount > 0 && <>
            <div><dt>Subtotal</dt><dd>{formatRupiah(invoice.total + invoice.discount)}</dd></div>
            <div><dt>Diskon</dt><dd>−{formatRupiah(invoice.discount)}</dd></div>
          </>}
          <div className="invoice-total"><dt>TOTAL</dt><dd>{formatRupiah(invoice.total)}</dd></div>
          {invoice.paid > 0 && <>
            <div><dt>{invoice.paymentStatus === "dp" ? "Uang muka (DP)" : "Dibayar"}</dt><dd>{formatRupiah(invoice.paid)}</dd></div>
            {invoice.paid > invoice.total
              ? <div><dt>Kelebihan pembayaran</dt><dd>{formatRupiah(invoice.paid - invoice.total)}</dd></div>
              : <div><dt>Sisa pembayaran</dt><dd><strong>{formatRupiah(invoice.total - invoice.paid)}</strong></dd></div>}
          </>}
        </dl>
        <footer className="invoice-payment">
          <div>
            <p><strong>Detail Pembayaran:</strong></p>
            <dl>
              {SHOP.banks.map(({ name, account }) => <div key={name}><dt>{name}</dt><dd>Nomor Rekening: {account}</dd></div>)}
            </dl>
            <p>Atas Nama: {SHOP.accountHolder}</p>
          </div>
          <ReceiptQr jobId={invoice.id} />
        </footer>
      </article>
    </main>
  );
}
