import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { WorkspaceHeader } from "@/components/workspace-header";
import { PaymentBadge, StatusBadge } from "@/components/status-badge";
import { requireRole } from "@/lib/auth";
import { formatDate, formatRupiah, formatSize, PAYMENT_METHOD, PRODUCTION_STATUS } from "@/lib/order-values";
import { formatOrderNumber, readInvoice, readOrder, readNonnegativeInteger } from "@/lib/orders";
import { readActiveFiles, uploadRestriction } from "@/lib/production";
import { InvoiceForm } from "./invoice-form";
import { JobFileEditor } from "./job-file-editor";

export const metadata: Metadata = { title: "Detail pesanan" };

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole("admin", "kasir", "designer");
  const orderId = readNonnegativeInteger((await params).id);
  if (!orderId) notFound();
  const result = await readOrder(orderId);
  if (!result) notFound();

  const { order, jobs } = result;
  const canManageNota = user.role === "admin" || user.role === "kasir";
  const canManageFiles = user.role === "admin" || user.role === "designer";
  const billing = canManageNota ? await readInvoice(order.id) : null;
  const files = canManageFiles ? await readActiveFiles(jobs.map((job) => job.id)) : null;
  const invoice = billing?.invoice;
  const invoiceJobs = jobs.map(({ id, product, option, quantity }) => ({ id, product, option, quantity }));

  return (
    <>
      <WorkspaceHeader user={user} page="orders" />
      <main className="page-wrap">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {user.role === "designer" && (
            <Link href="/dashboard/designer" className="action-secondary">Kembali ke dasbor</Link>
          )}
          <Link href="/pesanan" className="text-sm font-semibold text-accent hover:underline">Semua pesanan</Link>
          {user.role === "admin" && (
            <>
              <Link href={`/admin/pesanan/${order.id}`} className="action-secondary">Koreksi pesanan</Link>
              <Link href={`/admin/riwayat?pesanan=${order.id}`} className="action-secondary">Riwayat pesanan</Link>
            </>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-muted">Pesanan {formatOrderNumber(order.id)}</p>
            <h1 className="mt-1.5 text-3xl font-bold tracking-tight wrap-anywhere sm:text-4xl">{order.customerName}</h1>
            <p className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              <span>No. HP {order.phoneNumber}</span>
              <time dateTime={new Date(order.createdAt).toISOString()}>{formatDate(order.createdAt)}</time>
            </p>
          </div>
          <PaymentBadge status={order.paymentStatus} />
        </div>

        <div className={`mt-6 grid items-start gap-5 ${canManageNota ? "lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]" : ""}`}>
          <section className="panel min-w-0 overflow-hidden" aria-labelledby="jobs-heading">
            <h2 id="jobs-heading" className="border-b border-line px-4 py-4 text-xl font-bold sm:px-5">Surat kerja</h2>
            {jobs.length ? (
              <ul className="divide-y divide-line">
                {jobs.map((job) => {
                  const price = billing?.prices.get(job.id);
                  const jobFiles = files?.get(job.id) ?? [];
                  return (
                    <li key={job.id} className="grid gap-3 px-4 py-4 sm:px-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-muted">{job.id}</p>
                          <h3 className="mt-0.5 text-lg font-bold">{job.product}{job.option && ` · ${job.option}`}</h3>
                        </div>
                        <StatusBadge label={PRODUCTION_STATUS[job.productionStatus]} tone={job.productionStatus === "selesai" ? "success" : "active"} />
                      </div>
                      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                        <div><dt className="text-muted">Ukuran</dt><dd className="mt-0.5 font-semibold wrap-anywhere">{formatSize(job.width, job.height, job.unit)}</dd></div>
                        <div><dt className="text-muted">Jumlah</dt><dd className="mt-0.5 font-semibold">{job.quantity}</dd></div>
                        <div><dt className="text-muted">Designer</dt><dd className="mt-0.5 font-semibold wrap-anywhere">{job.designerUsername}</dd></div>
                        <div><dt className="text-muted">Dicetak oleh</dt><dd className="mt-0.5 font-semibold wrap-anywhere">{job.printedBy ?? "—"}</dd></div>
                      </dl>
                      {canManageNota && (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {price !== undefined && <p className="text-sm text-muted">{formatRupiah(price)} per unit · <strong className="text-ink">{formatRupiah(price * job.quantity)}</strong></p>}
                          <Link className="text-sm font-semibold text-accent hover:underline" href={`/sk/${job.id}/cetak`}>Pratinjau SK</Link>
                        </div>
                      )}
                      {files && (job.productionStatus !== "diambil" || jobFiles.length > 0) && (
                        <JobFileEditor jobId={job.id} files={jobFiles} requiresDesign={Boolean(job.requiresDesign)}
                          restriction={uploadRestriction({
                            requiresDesign: job.requiresDesign, status: job.productionStatus, paymentStatus: order.paymentStatus,
                          })} />
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : <p className="p-4 text-muted sm:px-5">Belum ada surat kerja.</p>}
          </section>

          {canManageNota && (
            <section className="panel min-w-0 p-4 sm:p-5" aria-labelledby="invoice-heading">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 id="invoice-heading" className="text-xl font-bold">{invoice ? "Nota" : "Buat nota"}</h2>
                  {invoice && <p className="mt-1 text-sm font-semibold text-muted">{invoice.id}</p>}
                </div>
                {invoice && <Link href={`/nota/${invoice.id}/cetak`} className="action-secondary">Pratinjau nota</Link>}
              </div>
              {invoice && (
                <dl className="mb-5 grid gap-2.5 border-b border-line pb-4 text-sm">
                  <div className="flex justify-between gap-2"><dt className="text-muted">Total nota</dt><dd className="font-semibold">{formatRupiah(invoice.total)}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-muted">{invoice.paymentStatus === "dp" ? "Uang muka (DP)" : "Dibayar"}</dt><dd className="font-semibold">{formatRupiah(invoice.paid)}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-muted">Sisa pembayaran</dt><dd className="font-semibold">{formatRupiah(invoice.total - invoice.paid)}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-muted">Jenis pembayaran</dt><dd className="font-semibold">{invoice.paymentMethod ? PAYMENT_METHOD[invoice.paymentMethod] : "—"}</dd></div>
                </dl>
              )}
              {invoice && <h3 className="mb-3 font-semibold">Perbarui pembayaran</h3>}
              {jobs.length ? <InvoiceForm key={invoice?.updatedAt ?? order.id} orderId={order.id} jobs={invoiceJobs} invoice={invoice} />
                : <p className="text-muted">Tambahkan surat kerja untuk membuat nota.</p>}
            </section>
          )}
        </div>
      </main>
    </>
  );
}
