"use client";

import { useActionState, useState } from "react";
import { RupiahInput } from "@/components/rupiah-input";
import { saveInvoice, saveInvoicePrices, savePayment } from "@/app/pesanan/actions";
import { formatRupiah, lineTotal, paymentMethods, roundRupiah, PAYMENT_STATUS, type PaymentStatus } from "@/lib/order-values";
import type { Invoice, Job, PendingReturn } from "@/lib/orders";
import { printReceipt } from "./print-receipt";

type InvoiceJob = Pick<Job, "id" | "sheetId" | "product" | "option" | "quantity" | "defaultPrice"> & {
  price?: number; variant?: string; item: number | null; combined: boolean; pieces?: number;
};

function usePricing(jobs: InvoiceJob[], invoice?: Invoice) {
  const savedDiscount = invoice?.discount ?? 0;
  const [overrides, setOverrides] = useState<Record<string, string | undefined>>({});
  const prices = Object.fromEntries(jobs.map((job) =>
    [job.id, overrides[job.id] ?? String(job.price ?? job.defaultPrice ?? "")]));
  const [amount, setAmount] = useState<string | null>(savedDiscount ? String(savedDiscount) : null);
  const [percent, setPercent] = useState(!savedDiscount);
  const [manual, setManual] = useState<string | null>(null);
  const repriced = jobs.some((job) => Number(prices[job.id]) !== job.price);
  const roundedSubtotal = jobs.reduce((sum, job) => sum + lineTotal(Number(prices[job.id]) || 0, job.quantity), 0);
  // Until something changes, show an issued nota with its saved totals.
  const untouched = invoice && !repriced && manual === null && !(percent && Number(amount)) && (percent ? 0 : Number(amount)) === savedDiscount;
  const subtotal = untouched ? invoice.total + savedDiscount : roundedSubtotal;
  const automatic = percent ? Math.round(subtotal * Number(amount) / 100) : Number(amount);
  const requested = manual === null ? subtotal - automatic : Number(manual);
  const total = untouched ? invoice.total : Math.max(0, roundRupiah(requested));
  const discount = untouched ? savedDiscount : requested < 0 ? automatic : subtotal - total;
  const changed = !untouched && (repriced || discount !== savedDiscount);

  function changeDiscount(value: string | null) {
    setAmount(value);
    setManual(null);
  }

  function changePrice(job: InvoiceJob, value: string | undefined) {
    setOverrides((current) => ({ ...current, [job.id]: value }));
    if (Number(prices[job.id]) !== Number(value ?? job.defaultPrice)) setManual(null);
  }

  return { prices, overrides, changePrice, amount, changeDiscount, percent, setPercent, manual, setManual, subtotal, total, discount, changed };
}

function PriceFields({ jobs, pricing }: { jobs: InvoiceJob[]; pricing: ReturnType<typeof usePricing> }) {
  const { prices, changePrice, amount, changeDiscount, percent, setPercent, manual, setManual, subtotal, total, discount } = pricing;
  return (
    <div className="grid gap-3">
      {jobs.map((job) => {
        const preset = job.defaultPrice;
        const special = preset != null && pricing.overrides[job.id] !== undefined;
        const product = [job.product, job.option, job.variant].filter(Boolean).join(" · ");
        const label = `${job.combined ? "Harga semua ukuran" : job.pieces ? "Harga per bentang" : "Harga satuan"} ${product} (Rp)`;
        return (
          <div key={job.id} className="grid min-w-0 gap-1.5 text-sm font-semibold">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="wrap-anywhere">{label}</span>
              {preset != null && (
                <button type="button" className="cursor-pointer text-accent hover:underline"
                  onClick={() => changePrice(job, special ? undefined : String(preset))}>
                  {special ? "Pakai harga standar" : "Harga khusus"}
                </button>
              )}
            </div>
            <span className="font-normal text-muted">{job.sheetId}{job.item && ` · Item ${job.item}`}
              {job.pieces ? ` · ${job.pieces} buah · ${job.quantity} bentang` : !job.combined && ` · ${job.quantity} unit`}</span>
            {preset != null && !special ? (
              <div className="flex flex-wrap justify-between gap-2 rounded-lg bg-surface px-3 py-2.5 tabular-nums">
                <input type="hidden" name={`standard:${job.id}`} value={preset} />
                <span>{job.combined ? "Total semua ukuran" : `${formatRupiah(job.quantity === 1 ? lineTotal(preset, 1) : preset)} × ${job.quantity}`}</span>
                <strong>{formatRupiah(lineTotal(preset, job.quantity))}</strong>
              </div>
            ) : (
              <>
                <RupiahInput aria-label={label} name={`price:${job.id}`} required autoFocus={special} selectOnFocus={special}
                  placeholder={preset == null ? "Harga belum diatur" : undefined}
                  value={prices[job.id]} onValueChange={(value) => changePrice(job, value)} />
                {special && <span className="font-normal text-muted">Harga standar {formatRupiah(preset)}. Perubahan hanya untuk nota ini.</span>}
              </>
            )}
          </div>
        );
      })}
      <input type="hidden" name="discount" value={discount} />
      {amount === null ? (
        <button type="button" className="action-secondary justify-self-start" onClick={() => changeDiscount("")}>+ Tambah diskon</button>
      ) : (
        <div className="grid gap-3 rounded-lg border border-line p-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <strong>Diskon nota</strong>
            <button type="button" className="cursor-pointer font-semibold text-accent hover:underline" onClick={() => changeDiscount(null)}>Hapus diskon</button>
          </div>
          <div className="flex items-center gap-2">
            {percent ? (
              <input className="field-control" aria-label="Diskon" autoFocus type="number" inputMode="decimal"
                min="0" max="100" step="0.01" placeholder="0" value={amount} onChange={(event) => changeDiscount(event.target.value)} />
            ) : (
              <RupiahInput aria-label="Diskon" autoFocus max={subtotal} placeholder="0" value={amount} onValueChange={changeDiscount} />
            )}
            <select aria-label="Jenis diskon" className="field-control w-24 shrink-0" value={percent ? "%" : "Rp"}
              onChange={(event) => { setPercent(event.target.value === "%"); changeDiscount(""); }}>
              <option>%</option><option>Rp</option>
            </select>
          </div>
          <div className="flex flex-wrap justify-between gap-1 text-muted">
            <span>Subtotal {formatRupiah(subtotal)}</span>
            <span>{manual === null ? "Diskon" : "Diskon akhir"} {formatRupiah(discount)}</span>
          </div>
          <label className="grid gap-1.5 font-semibold">
            Harga akhir (Rp)
            <RupiahInput max={subtotal} required value={manual ?? total} onValueChange={setManual} />
          </label>
          {manual === null ? <p className="text-muted">Total dibulatkan ke ribuan terdekat. Ubah harga akhir jika perlu.</p> : (
            <button type="button" className="cursor-pointer justify-self-start font-semibold text-accent hover:underline"
              onClick={() => setManual(null)}>Hitung ulang dari diskon</button>
          )}
        </div>
      )}
    </div>
  );
}

type InvoiceProps = {
  orderId: number; orderRevision: number; jobs: InvoiceJob[]; invoice?: Invoice; previous?: PendingReturn;
};

type FormControls = { action: (form: FormData) => void; pending: boolean; error: string | null };

function InvoiceButtons({ pending, payment, changed = true, cancel }: {
  pending: boolean; payment?: boolean; changed?: boolean; cancel?: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="submit" className="action-primary" disabled={!changed || pending}>
        {pending ? "Memproses…" : payment ? "Simpan pembayaran" : "Simpan nota"}
      </button>
      <button type="submit" className="action-secondary gap-2" name="intent" value="print" disabled={pending}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11.5h2" />
        </svg>
        Cetak nota
      </button>
      <button type="submit" className="action-secondary" name="intent" value="print-invoice" disabled={pending}>Cetak invoice (A5)</button>
      {cancel && <button className="action-secondary" type="button" onClick={cancel}>Batal</button>}
      {changed && <p className="basis-full text-sm text-muted">Cetak nota atau invoice juga menyimpan perubahan.</p>}
    </div>
  );
}

export function InvoiceForm(props: InvoiceProps) {
  const [editing, setEditing] = useState(false);
  const save = !props.invoice ? saveInvoice : editing ? saveInvoicePrices : savePayment;
  const [state, action, pending] = useActionState(async (_state: { error: string | null }, form: FormData) => {
    const result = await save(props.orderId, { error: null }, form);
    if (result.error) return { error: result.error };
    setEditing(false);
    return { error: result.print ? await printReceipt(result.print) : null };
  }, { error: null });
  const controls = { action, pending, error: state.error };
  const revision = props.invoice?.updatedAt ?? props.orderRevision;
  if (!props.invoice) return <PaymentForm key={revision} {...props} {...controls} />;
  if (editing) return <EditPrices key={revision} {...props} {...controls} invoice={props.invoice} cancel={() => setEditing(false)} />;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Perbarui pembayaran</h3>
        <button className="action-secondary" type="button" disabled={pending} onClick={() => setEditing(true)}>Edit nota</button>
      </div>
      <PaymentForm key={revision} {...props} {...controls} />
    </>
  );
}

function EditPrices({ orderRevision, jobs, invoice, cancel, action, pending, error }: InvoiceProps & FormControls & { invoice: Invoice; cancel: () => void }) {
  const pricing = usePricing(jobs, invoice);
  const { total, changed } = pricing;
  return (
    <form action={action}>
      <input type="hidden" name="invoiceId" value={invoice.id} />
      <input type="hidden" name="revision" value={invoice.updatedAt} />
      <input type="hidden" name="orderRevision" value={orderRevision} />
      <fieldset disabled={pending} className="grid min-w-0 gap-4">
        <h3 className="font-semibold">Edit nota</h3>
        <p className="text-sm text-muted">Nomor nota dan riwayat pembayaran tetap sama.</p>
        <PriceFields jobs={jobs} pricing={pricing} />
        <dl className="grid gap-2 rounded-lg bg-surface px-3.5 py-3 text-sm" aria-live="polite">
          <div className="flex justify-between gap-2"><dt>Total baru</dt><dd className="font-bold">{formatRupiah(total)}</dd></div>
          <div className="flex justify-between gap-2"><dt>Dibayar</dt><dd>{formatRupiah(invoice.paid)}</dd></div>
          <div className="flex justify-between gap-2">
            <dt>{invoice.paid > total ? "Kelebihan pembayaran" : invoice.paymentStatus === "bon_spesial" ? "Sisa Bon Spesial" : "Sisa pembayaran"}</dt>
            <dd className="font-bold">{formatRupiah(Math.abs(total - invoice.paid))}</dd>
          </div>
        </dl>
        {error && <p role="alert" className="form-error">{error}</p>}
        <InvoiceButtons pending={pending} changed={changed} cancel={cancel} />
      </fieldset>
    </form>
  );
}

function PaymentForm({ orderRevision, jobs, invoice, previous, action, pending, error }: InvoiceProps & FormControls) {
  const pricing = usePricing(jobs);
  const [status, setStatus] = useState<PaymentStatus>(invoice?.paymentStatus ?? "belum_bayar");
  const [method, setMethod] = useState<string>(invoice?.paymentMethod ?? "");
  const [deposit, setDeposit] = useState(invoice?.paid && invoice.paymentStatus !== "dibayar" ? String(invoice.paid) : "");

  const total = invoice?.total ?? pricing.total;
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
        {!invoice && <PriceFields jobs={jobs} pricing={pricing} />}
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
            <RupiahInput name="paidAmount" min={1} required value={deposit} onValueChange={setDeposit} />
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
        {error && <p role="alert" className="form-error">{error}</p>}
        <InvoiceButtons pending={pending} payment={Boolean(invoice)} />
      </fieldset>
    </form>
  );
}
