"use client";

import { useActionState, useState } from "react";
import { saveInvoice, savePayment } from "@/app/pesanan/actions";
import { formatRupiah, paymentMethods, PAYMENT_STATUS, type PaymentStatus } from "@/lib/order-values";
import type { Invoice, Job, PendingReturn } from "@/lib/orders";

type InvoiceJob = Pick<Job, "id" | "product" | "option" | "quantity">;

export function InvoiceForm({ orderId, orderRevision, jobs, invoice, previous }: {
  orderId: number; orderRevision: number; jobs: InvoiceJob[]; invoice?: Invoice; previous?: PendingReturn;
}) {
  const [state, action, pending] = useActionState((invoice ? savePayment : saveInvoice).bind(null, orderId), { error: null });
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<PaymentStatus>(invoice?.paymentStatus ?? "belum_bayar");
  const [method, setMethod] = useState<string>(invoice?.paymentMethod ?? "");
  const [deposit, setDeposit] = useState(invoice?.paid && invoice.paymentStatus !== "dibayar" ? String(invoice.paid) : "");

  const total = invoice?.total ?? jobs.reduce((sum, job) => sum + (Number(prices[job.id]) || 0) * job.quantity, 0);
  const paid = status === "dibayar" ? total : status === "dp" ? Number(deposit) || 0 : 0;
  const bon = status === "bon_spesial";
  const bonAmount = total - (invoice && invoice.paid < total ? invoice.paid : 0);
  const remaining = bon ? 0 : Math.max(0, total - paid);

  return (
    <form action={action}>
      <input type="hidden" name="orderRevision" value={orderRevision} />
      {invoice && <input type="hidden" name="revision" value={invoice.updatedAt} />}
      <fieldset disabled={pending} className="grid min-w-0 gap-4">
        {previous && (
          <div className="grid gap-2 rounded-lg bg-amber-100 p-4 text-sm text-amber-950">
            <strong>{previous.id} dibatalkan karena SK direvisi.</strong>
            <p>Nota pengganti dimulai dari Rp0. Catat hanya pembayaran baru.</p>
            <label className="flex items-start gap-2 font-semibold">
              <input className="mt-1 size-4 shrink-0" type="checkbox" required name="returned" value={previous.id} />
              Saya sudah menerima nota lama{previous.paid > 0 && ` dan mengembalikan seluruh pembayaran ${formatRupiah(previous.paid)} kepada pelanggan`}.
            </label>
          </div>
        )}
        {!invoice && (
          <div className="grid gap-3">
            {jobs.map((job) => (
              <label key={job.id} className="grid gap-1.5 text-sm font-semibold">
                Harga satuan {job.product}{job.option && ` · ${job.option}`} (Rp)
                <span className="text-sm font-normal text-muted">{job.id} · {job.quantity} unit</span>
                <input className="field-control" name={`price:${job.id}`} type="number" inputMode="numeric" min="0" step="1" required
                  value={prices[job.id] ?? ""} onChange={(event) => {
                    const value = event.target.value;
                    setPrices((previous) => ({ ...previous, [job.id]: value }));
                  }} />
              </label>
            ))}
          </div>
        )}
        <div className="grid gap-3 min-[480px]:grid-cols-2">
          <div className="grid gap-1.5 text-sm font-semibold">
            <label htmlFor="payment-status">Status pembayaran</label>
            <select id="payment-status" name="paymentStatus" className="field-control" value={status}
              onChange={(event) => setStatus(event.target.value as PaymentStatus)}>
              {Object.entries(PAYMENT_STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          {bon ? (
            <p className="self-end rounded-lg bg-surface p-3 text-sm" role="status">
              <strong>Bon Spesial {formatRupiah(bonAmount)}</strong>. Desain dan pengambilan diizinkan.
              Ubah ke Lunas saat uang diterima.
              {invoice?.paymentStatus === "dibayar" && invoice.paid > 0 && " Pembayaran sebelumnya akan dibatalkan di rekap."}
            </p>
          ) : <div className="grid gap-1.5 text-sm font-semibold">
            <label htmlFor="payment-method">Jenis pembayaran</label>
            <select id="payment-method" name="paymentMethod" className="field-control" value={method} onChange={(event) => setMethod(event.target.value)}
              required={status === "dp" || (status === "dibayar" && total > 0)}>
              <option value="">Pilih jenis</option>
              {paymentMethods(invoice?.paymentMethod).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>}
        </div>
        {status === "dp" && (
          <label className="grid gap-1.5 text-sm font-semibold">
            Total uang muka (Rp)
            <input name="paidAmount" className="field-control" type="number" inputMode="numeric" min="1" step="1" required
              value={deposit} onChange={(event) => setDeposit(event.target.value)} />
          </label>
        )}
        {(!invoice || remaining !== (invoice.paymentStatus === "bon_spesial" ? 0 : invoice.total - invoice.paid)) && (
          <dl className="grid gap-2 rounded-lg bg-surface px-3.5 py-3 text-sm" aria-live="polite">
            {!invoice && <div className="flex justify-between gap-2"><dt>Total nota</dt><dd className="font-bold tabular-nums">{formatRupiah(total)}</dd></div>}
            <div className="flex justify-between gap-2">
              <dt>{invoice ? "Sisa setelah disimpan" : "Sisa pembayaran"}</dt>
              <dd className="font-bold tabular-nums">{formatRupiah(remaining)}</dd>
            </div>
          </dl>
        )}
        {state.error && <p role="alert" className="form-error">{state.error}</p>}
        <div>
          <button type="submit" className="action-primary" disabled={pending}>
            {pending ? "Menyimpan…" : invoice ? "Simpan pembayaran" : "Buat nota"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
