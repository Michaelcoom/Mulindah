"use client";

import { useActionState, useState } from "react";
import { saveInvoice, saveInvoicePrices, savePayment } from "@/app/pesanan/actions";
import { formatRupiah, paymentMethods, PAYMENT_STATUS, type PaymentStatus } from "@/lib/order-values";
import type { Invoice, Job, PendingReturn } from "@/lib/orders";

type InvoiceJob = Pick<Job, "id" | "sheetId" | "product" | "option" | "quantity"> & { price?: number; item: number | null };

function PriceFields({ jobs, prices, onChange }: {
  jobs: InvoiceJob[]; prices: Record<string, string>; onChange: (id: string, value: string) => void;
}) {
  return (
    <div className="grid gap-3">
      {jobs.map((job) => (
        <label key={job.id} className="grid gap-1.5 text-sm font-semibold">
          Harga satuan {job.product}{job.option && ` · ${job.option}`} (Rp)
          <span className="text-sm font-normal text-muted">{job.sheetId}{job.item && ` · Item ${job.item}`} · {job.quantity} unit</span>
          <input className="field-control" name={`price:${job.id}`} type="number" inputMode="numeric" min="0" step="1" required
            value={prices[job.id] ?? ""} onChange={(event) => onChange(job.id, event.target.value)} />
        </label>
      ))}
    </div>
  );
}

type InvoiceProps = {
  orderId: number; orderRevision: number; jobs: InvoiceJob[]; invoice?: Invoice; previous?: PendingReturn;
};

function priceTotal(jobs: InvoiceJob[], prices: Record<string, string>) {
  return jobs.reduce((sum, job) => sum + (Number(prices[job.id]) || 0) * job.quantity, 0);
}

export function InvoiceForm(props: InvoiceProps) {
  const [editing, setEditing] = useState(false);
  if (!props.invoice) return <PaymentForm {...props} />;
  if (editing) return <EditPrices {...props} invoice={props.invoice} cancel={() => setEditing(false)} />;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Perbarui pembayaran</h3>
        <button className="action-secondary" type="button" onClick={() => setEditing(true)}>Edit nota</button>
      </div>
      <PaymentForm {...props} />
    </>
  );
}

function EditPrices({ orderId, orderRevision, jobs, invoice, cancel }: InvoiceProps & { invoice: Invoice; cancel: () => void }) {
  const [state, action, pending] = useActionState(saveInvoicePrices.bind(null, orderId), { error: null });
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(jobs.map((job) => [job.id, String(job.price ?? "")])));
  const total = priceTotal(jobs, prices);
  const changed = jobs.some((job) => Number(prices[job.id]) !== job.price);
  return (
    <form action={action}>
      <input type="hidden" name="invoiceId" value={invoice.id} />
      <input type="hidden" name="revision" value={invoice.updatedAt} />
      <input type="hidden" name="orderRevision" value={orderRevision} />
      <fieldset disabled={pending} className="grid min-w-0 gap-4">
        <h3 className="font-semibold">Edit nota</h3>
        <p className="text-sm text-muted">Nomor nota dan riwayat pembayaran tetap sama.</p>
        <PriceFields jobs={jobs} prices={prices} onChange={(id, value) => setPrices({ ...prices, [id]: value })} />
        <dl className="grid gap-2 rounded-lg bg-surface px-3.5 py-3 text-sm" aria-live="polite">
          <div className="flex justify-between gap-2"><dt>Total baru</dt><dd className="font-bold">{formatRupiah(total)}</dd></div>
          <div className="flex justify-between gap-2"><dt>Dibayar</dt><dd>{formatRupiah(invoice.paid)}</dd></div>
          <div className="flex justify-between gap-2">
            <dt>{invoice.paid > total ? "Kelebihan pembayaran" : invoice.paymentStatus === "bon_spesial" ? "Sisa Bon Spesial" : "Sisa pembayaran"}</dt>
            <dd className="font-bold">{formatRupiah(Math.abs(total - invoice.paid))}</dd>
          </div>
        </dl>
        {state.error && <p role="alert" className="form-error">{state.error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="action-primary" disabled={!changed || pending}>{pending ? "Menyimpan…" : "Simpan nota"}</button>
          <button className="action-secondary" type="button" onClick={cancel}>Batal</button>
        </div>
      </fieldset>
    </form>
  );
}

function PaymentForm({ orderId, orderRevision, jobs, invoice, previous }: InvoiceProps) {
  const [state, action, pending] = useActionState((invoice ? savePayment : saveInvoice).bind(null, orderId), { error: null });
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<PaymentStatus>(invoice?.paymentStatus ?? "belum_bayar");
  const [method, setMethod] = useState<string>(invoice?.paymentMethod ?? "");
  const [deposit, setDeposit] = useState(invoice?.paid && invoice.paymentStatus !== "dibayar" ? String(invoice.paid) : "");

  const total = invoice?.total ?? priceTotal(jobs, prices);
  const paid = status === "dibayar" ? total : status === "dp" ? Number(deposit) || 0 : 0;
  const bon = status === "bon_spesial";
  const bonAmount = total - (invoice && invoice.paid < total ? invoice.paid : 0);
  const remaining = bon ? 0 : Math.max(0, total - paid);

  function changeStatus(next: PaymentStatus) {
    setStatus(next);
    if (next === "hutang") setMethod("hutang");
    else if (method === "hutang") setMethod("");
  }

  function changeMethod(next: string) {
    setMethod(next);
    if (next === "hutang") setStatus("hutang");
    else if (status === "hutang") setStatus("belum_bayar");
  }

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
        {!invoice && <PriceFields jobs={jobs} prices={prices} onChange={(id, value) => setPrices({ ...prices, [id]: value })} />}
        <div className="grid gap-3 min-[480px]:grid-cols-2">
          <div className="grid gap-1.5 text-sm font-semibold">
            <label htmlFor="payment-status">Status pembayaran</label>
            <select id="payment-status" name="paymentStatus" className="field-control" value={status}
              onChange={(event) => changeStatus(event.target.value as PaymentStatus)}>
              {Object.entries(PAYMENT_STATUS).map(([value, label]) => (
                <option key={value} value={value} disabled={value === "hutang" && Boolean(invoice?.paid)}>{label}</option>
              ))}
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
            <select id="payment-method" name="paymentMethod" className="field-control" value={method} onChange={(event) => changeMethod(event.target.value)}
              required={status === "dp" || (status === "dibayar" && total > 0)}>
              <option value="">Pilih jenis</option>
              {paymentMethods(invoice?.paymentMethod).map(([value, label]) => (
                <option key={value} value={value} disabled={value === "hutang" && Boolean(invoice?.paid)}>{label}</option>
              ))}
            </select>
          </div>}
        </div>
        {status === "hutang" && (
          <p className="rounded-lg bg-surface p-3 text-sm" role="status">
            <strong>Hutang {formatRupiah(total)}</strong>. File bisa diunggah dan SK bisa dicetak.
            Sebelum pengambilan, pilih Lunas dan jenis pembayaran yang diterima.
          </p>
        )}
        {status === "dp" && (
          <label className="grid gap-1.5 text-sm font-semibold">
            Total uang muka (Rp)
            <input name="paidAmount" className="field-control" type="number" inputMode="numeric" min="1" step="1" required
              value={deposit} onChange={(event) => setDeposit(event.target.value)} />
          </label>
        )}
        {(!invoice || remaining !== (invoice.paymentStatus === "bon_spesial" ? 0 : Math.max(0, invoice.total - invoice.paid))) && (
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
