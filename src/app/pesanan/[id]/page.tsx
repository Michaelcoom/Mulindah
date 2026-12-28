import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { WorkspaceHeader } from "@/components/workspace-header";
import { PaymentBadge, StatusBadge } from "@/components/status-badge";
import { requireRole } from "@/lib/auth";
import { formatDate, formatRupiah, lineTotal, PAYMENT_METHOD, PRODUCTION_STATUS } from "@/lib/order-values";
import { formatOrderNumber, pendingReturn, readInvoice, readOrder, readNonnegativeInteger } from "@/lib/orders";
import { readActiveFiles, uploadRestriction } from "@/lib/production";
import { InvoiceForm } from "./invoice-form";
import { JobFileEditor } from "./job-file-editor";
import { JobFileLink } from "@/components/job-file-links";
import { SashPreview } from "@/components/sash-preview";
import { jobSpecificationRows } from "@/lib/job-specification-rows";
import { isSideSashModel, PHOTO_KEY, SASH_KEY, SASH_SLOTS } from "@/lib/catalog";
import { canCreateOrders } from "@/lib/roles";
import { canReviseJob } from "@/lib/order-corrections";
import { deletionVersion } from "@/lib/order-deletion";
import { variantField } from "@/lib/stock-values";
import { DeleteOrderButton } from "./delete-order-button";
import { PhotoPrint } from "./photo-print";
import { hasCombinedPrice, invoiceQuantity } from "@/lib/photo";

export const metadata: Metadata = { title: "Detail pesanan" };

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole("admin", "kasir", "designer", "photographer");
  const orderId = readNonnegativeInteger((await params).id);
  if (!orderId) notFound();
  const canManageNota = user.role === "admin" || user.role === "kasir";
  const [result, billing, previous] = await Promise.all([
    readOrder(orderId, undefined, canManageNota), canManageNota ? readInvoice(orderId) : null, canManageNota ? pendingReturn(orderId) : undefined,
  ]);
  if (!result) notFound();

  const { order, jobs } = result;
  if (user.role === "photographer" && (order.createdBy !== user.id || jobs.some((job) => job.catalogKey !== PHOTO_KEY))) notFound();
  const canManageFiles = user.role === "admin" || canCreateOrders(user.role);
  const files = canManageFiles ? await readActiveFiles(jobs.map((job) => job.id)) : null;
  const invoice = billing?.invoice;
  const groups = Map.groupBy(jobs, (job) => job.sheetId);
  const invoiceJobs = jobs.map((job) => {
    const { id, sheetId, product, option } = job;
    const quantity = invoiceQuantity(job);
    const lines = groups.get(sheetId)!;
    const field = variantField(job.catalogKey);
    const variant = job.catalogKey === PHOTO_KEY ? job.specifications.details?.map(({ label, value }) =>
      label === "Jumlah orang" ? `${value} orang` : label === "Edit" || label === "Cetak Foto" ? `${label} ${value}` : value).join(" · ")
      : field && String(job.specifications.values?.[field] ?? "");
    const pieces = job.specifications.piecesPerWidth ? job.quantity : undefined;
    return { id, sheetId, product, option, variant, quantity, pieces, combined: hasCombinedPrice(job.specifications), price: billing?.prices.get(id),
      defaultPrice: billing ? undefined : job.defaultPrice, item: lines.length > 1 ? lines.indexOf(job) + 1 : null };
  });

  return (
    <>
      <WorkspaceHeader user={user} page="orders" />
      <main className="page-wrap">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {canCreateOrders(user.role) && (
            <Link href={`/dashboard/${user.role}`} className="action-secondary">Kembali ke dasbor</Link>
          )}
          <Link href="/pesanan" className="text-sm font-semibold text-accent hover:underline">Semua pesanan</Link>
          {user.role === "admin" && (
            <>
              <Link href={`/admin/pesanan/${order.id}`} className="action-secondary">Koreksi pesanan</Link>
              <Link href={`/admin/riwayat?pesanan=${order.id}`} className="action-secondary">Riwayat pesanan</Link>
              <DeleteOrderButton id={order.id} number={formatOrderNumber(order.id)} customer={order.customerName}
                count={groups.size} paid={invoice?.paid ?? previous?.paid ?? 0} version={deletionVersion(result)} />
            </>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-muted">Pesanan {formatOrderNumber(order.id)}</p>
            <h1 className="mt-1.5 text-3xl font-bold tracking-tight wrap-anywhere sm:text-4xl">{order.customerName}</h1>
            <p className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              {order.phoneNumber && <span>No. HP {order.phoneNumber}</span>}
              <time dateTime={new Date(order.createdAt).toISOString()}>{formatDate(order.createdAt)}</time>
            </p>
          </div>
          <PaymentBadge status={order.paymentStatus} />
        </div>

        <div className={`mt-6 grid items-start gap-5 ${canManageNota ? "lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]" : ""}`}>
          <section className="panel min-w-0 overflow-hidden" aria-labelledby="jobs-heading">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-4 sm:px-5">
              <h2 id="jobs-heading" className="text-xl font-bold">Surat kerja</h2>
              {canManageNota && groups.size > 1 && (
                <Link className="action-secondary" href={`/sk/${jobs[0].sheetId}/cetak?semua=1`}>Pratinjau semua SK ({groups.size})</Link>
              )}
            </div>
            {jobs.length ? (
              <ul className="divide-y divide-line">
                {jobs.map((job, index) => {
                  const sheet = groups.get(job.sheetId)!;
                  const price = billing?.prices.get(job.id);
                  const activeFiles = files?.get(job.id) ?? [];
                  const jobFiles = activeFiles.filter((file) => file.sashSlot === null);
                  const sashFiles = activeFiles.filter((file) => file.sashSlot !== null);
                  const sash = job.specifications.sash ?? {};
                  const hasSashPreview = job.catalogKey === SASH_KEY && !isSideSashModel(job.specifications.values?.model) &&
                    (sashFiles.length > 0 || Object.values(sash).some(Boolean));
                  const sashContent = hasSashPreview ? Object.fromEntries(SASH_SLOTS.map((slot) => {
                    const file = sashFiles.find((image) => image.sashSlot === slot);
                    return [slot, { text: sash[slot], image: file ? `/api/sk/${job.id}/files/${file.id}?preview=1` : undefined }];
                  })) : null;
                  return (
                    <li key={job.id} className="grid gap-3 px-4 py-4 sm:px-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-muted">{job.sheetId}{invoiceJobs[index].item && ` · Item ${invoiceJobs[index].item}`}</p>
                          <h3 className="mt-0.5 text-lg font-bold">{job.product}{job.option && ` · ${job.option}`}</h3>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge label={job.productionStatus === "cetak" && job.printOpened ? "Sedang diproses" : PRODUCTION_STATUS[job.productionStatus]}
                            tone={job.productionStatus === "selesai" ? "success" : "active"} />
                          {canReviseJob(user, order.createdBy, job) && (
                            <Link href={`/pesanan/${order.id}/edit?sk=${job.id}`} className="action-secondary">Edit SK</Link>
                          )}
                        </div>
                      </div>
                      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                        <div><dt className="text-muted">{job.specifications.values?.category === "Foto" ? "Jumlah sesi" : "Jumlah"}</dt><dd className="mt-0.5 font-semibold">{job.quantity}</dd></div>
                        <div><dt className="text-muted">{job.catalogKey === PHOTO_KEY ? "Foto" : "Designer"}</dt><dd className="mt-0.5 font-semibold wrap-anywhere">{job.designerUsername}</dd></div>
                        <div><dt className="text-muted">Dicetak oleh</dt><dd className="mt-0.5 font-semibold wrap-anywhere">{job.printedBy ?? "—"}</dd></div>
                        {jobSpecificationRows(job).map(({ label, value }, index) => (
                          <div key={`${label}-${index}`} className={label === "Catatan" ? "col-span-full" : ""}>
                            <dt className="text-muted">{label}</dt><dd className="mt-0.5 font-semibold wrap-anywhere whitespace-pre-wrap">{value}</dd>
                          </div>
                        ))}
                      </dl>
                      {sashContent && <SashPreview content={sashContent} />}
                      {sashFiles.length > 0 && (
                        <ul aria-label="Gambar selempang" className="grid gap-1 text-sm">
                          {sashFiles.map((file) => <li key={file.id}><JobFileLink file={file} /></li>)}
                        </ul>
                      )}
                      {(canManageNota || user.role === "photographer") && (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {price !== undefined && <p className="text-sm text-muted">
                            {invoiceJobs[index].combined ? "Total semua ukuran" : invoiceJobs[index].pieces
                              ? `${invoiceJobs[index].quantity} bentang × ${formatRupiah(price)}` : `${formatRupiah(invoiceJobs[index].quantity === 1 ? lineTotal(price, 1, Boolean(invoice?.rounded)) : price)} per unit`} · <strong className="text-ink">{formatRupiah(lineTotal(price, invoiceJobs[index].quantity, Boolean(invoice?.rounded)))}</strong>
                          </p>}
                          {job.sheetId === job.id && <Link className="text-sm font-semibold text-accent hover:underline" href={`/sk/${job.sheetId}/cetak`}>Pratinjau SK</Link>}
                        </div>
                      )}
                      {files && (job.productionStatus !== "diambil" || jobFiles.length > 0) && (
                        <JobFileEditor jobId={job.id} files={jobFiles} requiresDesign={Boolean(job.requiresDesign)} photo={job.catalogKey === PHOTO_KEY}
                          restriction={uploadRestriction({
                            requiresDesign: job.requiresDesign, status: job.productionStatus, paymentStatus: order.paymentStatus,
                          })} />
                      )}
                      {user.role === "photographer" && sheet.at(-1) === job &&
                        sheet.some((item) => item.productionStatus === "foto" || item.productionStatus === "selesai_cetak") && (
                        <PhotoPrint sheetId={job.sheetId} revision={Math.max(...sheet.map((item) => item.updatedAt))} count={sheet.length}
                          finished={sheet.every((item) => item.productionStatus !== "foto")}
                          hasInvoice={Boolean(order.invoiceId)} />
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
              </div>
              {invoice && (
                <dl className="mb-5 grid gap-2.5 border-b border-line pb-4 text-sm">
                  {invoice.discount > 0 && <>
                    <div className="flex justify-between gap-2"><dt className="text-muted">Subtotal</dt><dd>{formatRupiah(invoice.total + invoice.discount)}</dd></div>
                    <div className="flex justify-between gap-2"><dt className="text-muted">Diskon</dt><dd>−{formatRupiah(invoice.discount)}</dd></div>
                  </>}
                  <div className="flex justify-between gap-2"><dt className="text-muted">Total nota</dt><dd className="font-semibold">{formatRupiah(invoice.total)}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-muted">{invoice.paymentStatus === "dp" ? "Uang muka (DP)" : "Dibayar"}</dt><dd className="font-semibold">{formatRupiah(invoice.paid)}</dd></div>
                  {invoice.paymentStatus === "bon_spesial" && <div className="flex justify-between gap-2"><dt className="text-muted">Bon Spesial</dt><dd className="font-semibold">{formatRupiah(invoice.total - invoice.paid)}</dd></div>}
                  <div className="flex justify-between gap-2"><dt className="text-muted">Sisa pembayaran</dt><dd className="font-semibold">{formatRupiah(invoice.paymentStatus === "bon_spesial" ? 0 : Math.max(0, invoice.total - invoice.paid))}</dd></div>
                  {invoice.paid > invoice.total && <div className="flex justify-between gap-2"><dt className="text-muted">Kelebihan pembayaran</dt><dd className="font-semibold">{formatRupiah(invoice.paid - invoice.total)}</dd></div>}
                  <div className="flex justify-between gap-2"><dt className="text-muted">Jenis pembayaran</dt><dd className="font-semibold">{invoice.paymentMethod ? PAYMENT_METHOD[invoice.paymentMethod] : "—"}</dd></div>
                </dl>
              )}
              {jobs.length ? <InvoiceForm key={order.id} orderId={order.id} orderRevision={order.updatedAt}
                  jobs={invoiceJobs} invoice={invoice} previous={previous} />
                : <p className="text-muted">Tambahkan surat kerja untuk membuat nota.</p>}
            </section>
          )}
        </div>
      </main>
    </>
  );
}
