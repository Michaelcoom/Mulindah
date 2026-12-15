import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WorkspaceHeader } from "@/components/workspace-header";
import { requireRole } from "@/lib/auth";
import { formatDate, formatRupiah, PAYMENT_METHOD } from "@/lib/order-values";
import { MONTH_LABELS, RECAP_PERIODS, recapLink, recapPeriod, type RecapParams } from "@/lib/recap-period";
import { readTransactionRecap, RECAP_PAGE_SIZE } from "@/lib/transaction-recap";

export const metadata: Metadata = { title: "Rekap transaksi" };

const transactionLabels = { invoice: "Nota dibuat", payment: "Pembayaran", adjustment: "Koreksi pembayaran" };
const countFormat = new Intl.NumberFormat("id-ID");
const periods = Object.keys(RECAP_PERIODS) as (keyof typeof RECAP_PERIODS)[];

export default async function RecapPage({ searchParams }: { searchParams: Promise<RecapParams> }) {
  const user = await requireRole("kasir", "admin");
  const params = await searchParams;
  const range = recapPeriod(params);
  const requested = typeof params.halaman === "string" ? Number(params.halaman) : 1;
  const page = Number.isSafeInteger(requested) && requested > 0 && Number.isSafeInteger(requested * RECAP_PAGE_SIZE) ? requested : 1;
  const recap = await readTransactionRecap(range.start, range.end, page);
  if (page > recap.lastPage) redirect(recapLink(range.period, range.date, recap.lastPage));

  const needsYear = range.period === "bulan" || range.period === "tahun";
  const paymentHistoryAvailable = range.end > recap.paymentHistoryStart;

  return (
    <>
      <WorkspaceHeader user={user} page="recap" />
      <main className="page-wrap">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Rekap transaksi</h1>
        <section className="panel mt-5 grid gap-4 p-4 sm:p-5" aria-label="Pilih periode">
          <nav className="flex flex-wrap gap-2" aria-label="Jenis periode">
            {periods.map((period) => (
              <Link key={period} href={recapLink(period, range.date)} aria-current={period === range.period ? "page" : undefined}
                className={period === range.period ? "action-primary" : "action-secondary"}>{RECAP_PERIODS[period]}</Link>
            ))}
          </nav>
          <form key={`${range.period}-${range.date}`} action="/rekap" className="flex flex-wrap items-end gap-3">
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
              {range.previous && <Link href={recapLink(range.period, range.previous)} className="action-secondary">Periode sebelumnya</Link>}
              {range.next && <Link href={recapLink(range.period, range.next)} className="action-secondary">Periode berikutnya</Link>}
            </nav>
          </div>
          <dl className="mt-3 grid gap-3 sm:grid-cols-3">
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
          </dl>
          {range.start < recap.paymentHistoryStart && (
            <p className="mt-2 text-sm text-muted">Riwayat pembayaran tersedia mulai {formatDate(recap.paymentHistoryStart)}.</p>
          )}
        </section>

        <section className="panel mt-6 overflow-hidden" aria-labelledby="transaction-history">
          <h2 id="transaction-history" className="border-b border-line p-4 text-xl font-bold sm:px-5">Riwayat transaksi</h2>
          {recap.transactions.length ? (
            <ul className="divide-y divide-line">
              {recap.transactions.map((entry) => (
                <li key={`${entry.kind}-${entry.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <Link href={`/pesanan/${entry.orderId}`} className="font-bold text-accent wrap-anywhere hover:underline">{entry.invoiceId}</Link>
                    <p className="text-sm text-muted wrap-anywhere">{entry.customer}</p>
                  </div>
                  <div className="text-right">
                    <p className={`font-bold tabular-nums ${entry.amount < 0 ? "text-red-800" : ""}`}>{formatRupiah(entry.amount)}</p>
                    <p className="text-sm text-muted">{transactionLabels[entry.kind]}{entry.method && ` · ${PAYMENT_METHOD[entry.method]}`}</p>
                  </div>
                  <p className="col-span-2 text-sm text-muted wrap-anywhere">
                    <time dateTime={new Date(entry.date).toISOString()}>{formatDate(entry.date)}</time> · {entry.actor}
                  </p>
                </li>
              ))}
            </ul>
          ) : <p className="p-5 text-muted">Belum ada transaksi pada periode ini.</p>}
        </section>
        {recap.lastPage > 1 && (
          <nav aria-label="Halaman transaksi" className="mt-4 flex flex-wrap items-center justify-end gap-3">
            {page > 1 && <Link href={recapLink(range.period, range.date, page - 1)} className="action-secondary">Sebelumnya</Link>}
            <span className="text-sm text-muted">Halaman {page} dari {recap.lastPage}</span>
            {page < recap.lastPage && <Link href={recapLink(range.period, range.date, page + 1)} className="action-secondary">Berikutnya</Link>}
          </nav>
        )}
      </main>
    </>
  );
}
