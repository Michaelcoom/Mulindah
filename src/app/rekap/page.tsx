import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WorkspaceHeader } from "@/components/workspace-header";
import { requireRole } from "@/lib/auth";
import { formatDate, formatRupiah, PAYMENT_METHOD, PAYMENT_STATUS } from "@/lib/order-values";
import { MONTH_LABELS, RECAP_PERIODS, recapLink, recapPeriod, type RecapParams } from "@/lib/recap-period";
import { readTransactionRecap, RECAP_PAGE_SIZE, transactionLabels } from "@/lib/transaction-recap";
import { VisibilityButton } from "./visibility-button";

export const metadata: Metadata = { title: "Rekap transaksi" };

const countFormat = new Intl.NumberFormat("id-ID");
const periods = Object.keys(RECAP_PERIODS) as (keyof typeof RECAP_PERIODS)[];

export default async function RecapPage({ searchParams }: { searchParams: Promise<RecapParams> }) {
  const user = await requireRole("kasir", "admin");
  const params = await searchParams;
  const range = recapPeriod(params);
  const requested = typeof params.halaman === "string" ? Number(params.halaman) : 1;
  const page = Number.isSafeInteger(requested) && requested > 0 && Number.isSafeInteger(requested * RECAP_PAGE_SIZE) ? requested : 1;
  const hidden = user.role === "admin" && params.tersembunyi === "1";
  const recap = await readTransactionRecap(range.start, range.end, page, hidden);
  if (page > recap.lastPage) redirect(recapLink(range.period, range.date, recap.lastPage, hidden));

  const needsYear = range.period === "bulan" || range.period === "tahun";
  const paymentHistoryAvailable = range.end > recap.paymentHistoryStart;

  return (
    <>
      <WorkspaceHeader user={user} page="recap" />
      <main className="page-wrap">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Rekap transaksi</h1>
          <div className="flex flex-wrap gap-2">
            {user.role === "admin" && (
              <Link className="action-secondary" href={recapLink(range.period, range.date, 1, !hidden)}>
                {hidden ? "Kembali ke rekap" : "Transaksi tersembunyi"}
              </Link>
            )}
            {!hidden && <a className="action-primary" download href={`/rekap/unduh?periode=${range.period}&tanggal=${range.date}`}>Unduh Excel (.xlsx)</a>}
          </div>
        </div>
        {hidden && <p className="mt-3 rounded-lg bg-surface p-3 font-semibold">Transaksi tersembunyi tidak dihitung dalam rekap dan tidak masuk ke Excel.</p>}
        <section className="panel mt-5 grid gap-4 p-4 sm:p-5" aria-label="Pilih periode">
          <nav className="flex flex-wrap gap-2" aria-label="Jenis periode">
            {periods.map((period) => (
              <Link key={period} href={recapLink(period, range.date, 1, hidden)} aria-current={period === range.period ? "page" : undefined}
                className={period === range.period ? "action-primary" : "action-secondary"}>{RECAP_PERIODS[period]}</Link>
            ))}
          </nav>
          <form key={`${range.period}-${range.date}`} action="/rekap" className="flex flex-wrap items-end gap-3">
            {hidden && <input type="hidden" name="tersembunyi" value="1" />}
            <input type="hidden" name="periode" value={range.period} />
            {!needsYear && (
              <label className="grid gap-1.5 text-sm font-semibold">
                {range.period === "minggu" ? "Tanggal dalam minggu" : "Tanggal"}
                <input type="date" name="tanggal" defaultValue={range.date} required className="field-control" />
              </label>
            )}
            {range.period === "bulan" && (
              <div className="grid gap-1.5 text-sm font-semibold">
                <label htmlFor="recap-month">Bulan</label>
                <select id="recap-month" name="bulan" defaultValue={range.month} className="field-control">
                  {MONTH_LABELS.map((month, index) => <option key={month} value={String(index + 1).padStart(2, "0")}>{month}</option>)}
                </select>
              </div>
            )}
            {needsYear && (
              <label className="grid gap-1.5 text-sm font-semibold">
                Tahun
                <input name="tahun" type="number" min={1} max={9999} step={1} defaultValue={range.year} required className="field-control w-28" />
              </label>
            )}
            <button type="submit" className="action-secondary">Tampilkan</button>
          </form>
        </section>

        <section className="mt-6" aria-labelledby="recap-total">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="recap-total" className="text-xl font-bold sm:text-2xl">{range.label}</h2>
            <nav className="flex flex-wrap gap-2" aria-label="Ganti periode">
              {range.previous && <Link href={recapLink(range.period, range.previous, 1, hidden)} className="action-secondary">Periode sebelumnya</Link>}
              {range.next && <Link href={recapLink(range.period, range.next, 1, hidden)} className="action-secondary">Periode berikutnya</Link>}
            </nav>
          </div>
          <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="panel p-4">
              <dt className="text-sm font-semibold text-muted">Total nilai nota</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums wrap-anywhere">{formatRupiah(recap.invoiceTotal)}</dd>
            </div>
            <div className="panel p-4">
              <dt className="text-sm font-semibold text-muted">Pembayaran bersih tercatat</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums wrap-anywhere">{paymentHistoryAvailable ? formatRupiah(recap.paymentTotal) : "—"}</dd>
            </div>
            <div className="panel p-4">
              <dt className="text-sm font-semibold text-muted">Jumlah nota</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums">{countFormat.format(recap.invoiceCount)}</dd>
            </div>
            <div className="panel p-4">
              <dt className="text-sm font-semibold text-muted">Sisa Bon Spesial</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums wrap-anywhere">{formatRupiah(recap.bonTotal)}</dd>
              <dd className="mt-1 text-xs text-muted">Dari nota periode ini</dd>
            </div>
          </dl>
          {range.start < recap.paymentHistoryStart && (
            <p className="mt-2 text-sm text-muted">Riwayat pembayaran tersedia mulai {formatDate(recap.paymentHistoryStart)}.</p>
          )}
        </section>

        <section className="panel mt-6 overflow-hidden" aria-labelledby="payment-methods">
          <div className="px-4 py-4 sm:px-5">
            <h2 id="payment-methods" className="text-xl font-bold">Pembayaran per jenis</h2>
            <p className="mt-1 text-sm text-muted">
              {paymentHistoryAvailable ? "Jumlah bersih setelah koreksi dan pengembalian dana." : "Riwayat pembayaran belum tersedia untuk periode ini."}
            </p>
          </div>
          {paymentHistoryAvailable && (
            <dl className="flex flex-wrap gap-px border-t border-line bg-line">
              {recap.methods.map(({ key, label, net, received, deducted }) => (
                <div key={key} className="flex min-w-0 grow basis-full flex-wrap items-baseline justify-between gap-x-3 gap-y-1 bg-paper px-4 py-3 sm:basis-[calc(50%-1px)] sm:px-5 lg:basis-[calc(33.333%-1px)]">
                  <dt className="text-sm font-semibold text-muted">{label}</dt>
                  <dd className={`font-bold tabular-nums wrap-anywhere ${net < 0 ? "text-red-800" : ""}`}>{formatRupiah(net)}</dd>
                  {deducted > 0 && <dd className="basis-full text-xs text-muted tabular-nums wrap-anywhere">
                    Masuk {formatRupiah(received)} · Pengurang {formatRupiah(deducted)}
                  </dd>}
                </div>
              ))}
            </dl>
          )}
        </section>

        <section className="panel mt-6 overflow-hidden" aria-labelledby="transaction-history">
          <h2 id="transaction-history" className="border-b border-line p-4 text-xl font-bold sm:px-5">{hidden ? "Transaksi tersembunyi" : "Riwayat transaksi"}</h2>
          {recap.transactions.length ? (
            <ul className="divide-y divide-line">
              {recap.transactions.map((entry) => (
                <li key={`${entry.kind}-${entry.id}`} className="click-row grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <Link href={`/pesanan/${entry.orderId}`} className="row-target font-bold text-accent wrap-anywhere hover:underline">{entry.invoiceId}</Link>
                    <p className="text-sm text-muted wrap-anywhere">{entry.customer}</p>
                    {entry.status === "batal" ? <p className="text-sm font-semibold">Nota dibatalkan</p> :
                      entry.kind === "invoice" && <p className="text-sm font-semibold">{PAYMENT_STATUS[entry.status]}</p>}
                  </div>
                  <div className="text-right">
                    <p className={`font-bold tabular-nums ${entry.amount < 0 ? "text-red-800" : ""}`}>{formatRupiah(entry.amount)}</p>
                    <p className="text-sm text-muted">{transactionLabels[entry.kind]}{entry.method && ` · ${PAYMENT_METHOD[entry.method]}`}</p>
                  </div>
                  <div className="col-span-2 flex flex-wrap items-center justify-between gap-x-3">
                    <p className="text-sm text-muted wrap-anywhere">
                      <time dateTime={new Date(entry.date).toISOString()}>{formatDate(entry.date)}</time> · {entry.actor}
                    </p>
                    {user.role === "admin" && <VisibilityButton invoice={entry.kind === "invoice" || !!entry.hiddenInvoice}
                      id={entry.hiddenInvoice ? entry.orderId : entry.id} invoiceId={entry.invoiceId} hidden={hidden} />}
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="p-5 text-muted">Belum ada transaksi pada periode ini.</p>}
        </section>
        {recap.lastPage > 1 && (
          <nav aria-label="Halaman transaksi" className="mt-4 flex flex-wrap items-center justify-end gap-3">
            {page > 1 && <Link href={recapLink(range.period, range.date, page - 1, hidden)} className="action-secondary">Sebelumnya</Link>}
            <span className="text-sm text-muted">Halaman {page} dari {recap.lastPage}</span>
            {page < recap.lastPage && <Link href={recapLink(range.period, range.date, page + 1, hidden)} className="action-secondary">Berikutnya</Link>}
          </nav>
        )}
      </main>
    </>
  );
}
