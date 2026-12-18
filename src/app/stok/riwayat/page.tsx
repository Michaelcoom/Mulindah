import type { Metadata } from "next";
import Link from "next/link";
import { WorkspaceHeader } from "@/components/workspace-header";
import { requireRole } from "@/lib/auth";
import { readMovements } from "@/lib/inventory";
import { formatDate } from "@/lib/order-values";
import { formatStock, movementNames } from "@/lib/stock-values";

export const metadata: Metadata = { title: "Riwayat stok" };

export default async function HistoryPage({ searchParams }: {
  searchParams: Promise<{ barang?: string; halaman?: string }>;
}) {
  const user = await requireRole("admin");
  const params = await searchParams;
  const id = Number(params.barang);
  const itemId = Number.isSafeInteger(id) && id > 0 ? id : null;
  const requested = Number(params.halaman);
  const page = Number.isSafeInteger(requested) && requested > 0 && requested < 100000000 ? requested : 1;
  const { entries, hasNext } = await readMovements(itemId, page);
  const link = (next: number) => `/stok/riwayat?halaman=${next}${itemId ? "&barang=" + itemId : ""}`;
  return (
    <>
      <WorkspaceHeader user={user} page="stock" />
      <main className="page-wrap">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Riwayat stok</h1>
          <Link className="action-secondary" href="/stok">Kembali ke stok</Link>
        </div>
        {itemId && <div className="mt-5 flex flex-wrap items-center gap-3">
          <h2 className="text-xl font-bold wrap-anywhere">{entries[0]?.name}</h2>
          <Link className="text-sm font-semibold text-accent hover:underline" href="/stok/riwayat">Lihat semua produk</Link>
        </div>}
        <ul className="panel mt-5 divide-y divide-line">
          {entries.map((entry) => (
            <li key={entry.id} className="flex flex-wrap justify-between gap-3 p-4 sm:p-5">
              <div className="min-w-0 flex-1 basis-48 wrap-anywhere">
                <Link className="font-bold text-accent hover:underline" href={`/stok/riwayat?barang=${entry.itemId}`}>{entry.name}</Link>
                <p className="my-1 text-sm font-semibold">{movementNames[entry.kind]}{entry.sheetId && ` · ${entry.sheetId}`}</p>
                <p className="text-sm text-muted">{formatDate(entry.createdAt)} · {entry.actor}</p>
                {entry.note && <p className="mt-2 text-sm whitespace-pre-wrap">{entry.note}</p>}
              </div>
              <div className="max-w-full wrap-anywhere tabular-nums sm:text-right">
                <strong className={entry.delta < 0 ? "text-red-800" : "text-emerald-800"}>
                  {entry.delta > 0 && "+"}{formatStock(entry.delta, entry.unit)}
                </strong>
                <p className={`mt-1 text-sm ${entry.balance < 0 ? "font-bold text-red-800" : "text-muted"}`}>Saldo {formatStock(entry.balance, entry.unit)}</p>
              </div>
            </li>
          ))}
          {!entries.length && <li className="p-5 text-muted">Belum ada riwayat stok.</li>}
        </ul>
        {(page > 1 || hasNext) && <nav className="mt-4 flex flex-wrap items-center justify-end gap-3">
          {page > 1 && <Link href={link(page - 1)} className="action-secondary">Sebelumnya</Link>}
          <span className="text-sm">Halaman {page}</span>
          {hasNext && <Link href={link(page + 1)} className="action-secondary">Berikutnya</Link>}
        </nav>}
      </main>
    </>
  );
}
