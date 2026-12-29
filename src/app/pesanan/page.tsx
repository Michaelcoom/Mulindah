import type { Metadata } from "next";
import Link from "next/link";
import { PaymentBadge, StatusBadge } from "@/components/status-badge";
import { TableFilter } from "@/components/table-filter";
import { WorkspaceHeader } from "@/components/workspace-header";
import { requireRole } from "@/lib/auth";
import { formatOrderNumber, listOrders } from "@/lib/orders";
import { formatDate, PRODUCTION_STATUS } from "@/lib/order-values";
import { canCreateOrders } from "@/lib/roles";
import { getDatabase } from "@/lib/db";
import { filterQuery, readFilterProducts, readTableFilters, type FilterParams, type TableFilters } from "@/lib/table-filters";
import { retryFileRemoval } from "@/app/admin/pesanan/[id]/actions";

export const metadata: Metadata = { title: "Pesanan" };

type Params = FilterParams & { q?: string | string[]; halaman?: string | string[]; dihapus?: string };

function paginationUrl(query: string, filters: TableFilters, page: number) {
  const params = filterQuery(filters);
  if (query) params.set("q", query);
  if (page > 1) params.set("halaman", String(page));
  return params.size ? `/pesanan?${params}` : "/pesanan";
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireRole("admin", "designer", "kasir", "photographer");
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const filters = readTableFilters(params);
  const filtered = Boolean(query) || filterQuery(filters).size > 0;
  const requested = typeof params.halaman === "string" ? Number(params.halaman) : 1;
  const page = requested > 0 && Number.isSafeInteger(requested * 25) && Number.isInteger(requested) ? requested : 1;
  const deleted = user.role === "admin" && typeof params.dihapus === "string" ? Number(params.dihapus) : 0;
  const [{ orders, hasNext }, pending, products] = await Promise.all([
    listOrders(query, page, user.role === "photographer" ? user.id : null, filters),
    user.role === "admin" ? (await getDatabase()).values<number>("SELECT DISTINCT order_id FROM pending_order_files") : [],
    user.role === "photographer" ? undefined : readFilterProducts(),
  ]);
  return (
    <>
      <WorkspaceHeader user={user} page="orders" />
      <main className="page-wrap">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Pesanan</h1>
          {canCreateOrders(user.role) && <Link href="/pesanan/baru" className="action-primary">Pesanan baru</Link>}
        </div>
        {Number.isSafeInteger(deleted) && deleted > 0 && (
          <p role="status" className="mt-4 font-semibold text-emerald-800">Pesanan {formatOrderNumber(deleted)} dihapus.</p>
        )}
        {pending.map((id) => (
          <form key={id} action={retryFileRemoval.bind(null, id)} className="form-error mt-4 flex flex-wrap items-center justify-between gap-2">
            <span>File pesanan {formatOrderNumber(id)} belum sepenuhnya terhapus dari penyimpanan.</span>
            <button type="submit" className="action-secondary">Coba hapus file lagi</button>
          </form>
        ))}
        <TableFilter key={query} action="/pesanan" reset={filtered && "/pesanan"} filters={filters} products={products} payment status
          className="panel my-5 p-4 sm:p-5">
          <label className="grid gap-1.5 text-sm font-semibold">
            Cari pesanan
            <input type="search" name="q" defaultValue={query} placeholder="Nama, NotaID, atau SKid" maxLength={120} className="field-control" />
          </label>
        </TableFilter>
        <section className="panel overflow-hidden" aria-label="Daftar pesanan">
          {orders.length ? (
            <table className="queue-table" role="table" aria-label="Daftar pesanan">
              <thead role="rowgroup"><tr role="row" className="text-sm text-muted">
                <th scope="col" role="columnheader">Pelanggan</th>
                <th scope="col" role="columnheader">Surat kerja · Status produksi</th>
                <th scope="col" role="columnheader">Nota</th>
                <th scope="col" role="columnheader">Pembayaran</th>
              </tr></thead>
              <tbody role="rowgroup">
                {orders.map((order) => (
                  <tr key={order.id} role="row" className="click-row">
                    <th scope="row" role="rowheader" className="break-words">
                      <Link href={`/pesanan/${order.id}`} className="row-target font-bold text-accent hover:underline">{order.customerName}</Link>
                      <p className="mt-0.5 text-sm font-normal text-muted">{formatDate(order.createdAt)}</p>
                    </th>
                    <td role="cell" className="text-sm font-medium">
                      {!order.jobs.length && formatOrderNumber(order.id)}
                      {order.jobs.map((job) => (
                        <div key={job.id} className="flex flex-wrap items-center gap-2 py-0.5">
                          {job.id}
                          <StatusBadge label={job.printing ? "Sedang diproses" : job.status === "cetak" ? "Antrean cetak" : PRODUCTION_STATUS[job.status]}
                            tone={job.status === "selesai" ? "success" : job.status === "diambil" ? "neutral" : "active"} />
                        </div>
                      ))}
                    </td>
                    <td role="cell" className="text-sm font-medium">{order.invoiceId ?? "—"}</td>
                    <td role="cell"><PaymentBadge status={order.paymentStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="p-5 text-muted">{filtered ? "Tidak ada pesanan yang cocok." : "Belum ada pesanan untuk ditampilkan."}</p>
          )}
        </section>
        {(page > 1 || hasNext) && (
          <nav aria-label="Halaman pesanan" className="mt-4 flex items-center justify-end gap-3">
            {page > 1 && <Link href={paginationUrl(query, filters, page - 1)} className="action-secondary">Sebelumnya</Link>}
            <span className="text-sm text-muted">Halaman {page}</span>
            {hasNext && <Link href={paginationUrl(query, filters, page + 1)} className="action-secondary">Berikutnya</Link>}
          </nav>
        )}
      </main>
    </>
  );
}
