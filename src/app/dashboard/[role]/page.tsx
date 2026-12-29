import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { JobFileLink } from "@/components/job-file-links";
import { PaymentBadge, ProductionBadge, StatusBadge } from "@/components/status-badge";
import { TableFilter } from "@/components/table-filter";
import { WorkspaceHeader } from "@/components/workspace-header";
import { requireRole } from "@/lib/auth";
import { readDashboard } from "@/lib/dashboard";
import { formatDate, isApproved } from "@/lib/order-values";
import { readActiveFiles, readRecentOperators } from "@/lib/production";
import { canCreateOrders, DASHBOARD_ROLES, isRole, ROLE_LABEL, SCAN_LABEL, type Role } from "@/lib/roles";
import { PHOTO_KEY } from "@/lib/catalog";
import { filterQuery, readFilterProducts, readTableFilters, type FilterParams, type TableFilters } from "@/lib/table-filters";
import { OperatorPrint } from "./operator-print";

type PageProps = { params: Promise<{ role: string }>; searchParams: Promise<FilterParams & { halaman?: string | string[]; tab?: string | string[] }> };
type Job = Awaited<ReturnType<typeof readDashboard>>["jobs"][number];

const numberFormat = new Intl.NumberFormat("id-ID");

export const metadata: Metadata = { title: "Dasbor" };

// Cards whose SKs are all in the table below open it with the matching filter.
function metricFilter(role: Role, key: string): TableFilters | undefined {
  if (role === "designer") {
    return key === "awaitingApproval" ? { bayar: "belum_disetujui" } : key === "readyDesign" ? { bayar: "disetujui" } : undefined;
  }
  if (role !== "admin" && role !== "kasir") return undefined;
  const filters: Record<string, TableFilters> = {
    noInvoice: { bayar: "tanpa_nota" },
    readyDesign: { bayar: "disetujui", status: "desain" },
    print: { status: "cetak" },
    readyPickup: { bayar: "lunas_bon", status: "selesai" },
    needsPaymentAtPickup: { bayar: "belum_lunas", status: "selesai" },
  };
  return filters[key];
}

function QueueStatus({ job, role }: { job: Job; role: Role }) {
  if (role === "designer") {
    const approved = isApproved(job.paymentStatus);
    return approved ? <StatusBadge label="Siap desain" tone="success" /> : <StatusBadge label="Menunggu persetujuan" tone="warning" />;
  }

  return (
    <div className="flex flex-wrap gap-2">
      <ProductionBadge status={job.productionStatus} />
      <PaymentBadge status={job.paymentStatus} />
    </div>
  );
}

export default async function RoleDashboard({ params, searchParams }: PageProps) {
  const { role } = await params;
  if (!isRole(role)) notFound();
  if (role === "pickup") redirect("/scan");
  const user = await requireRole("admin", role);
  const { halaman, tab, ...filterParams } = await searchParams;
  const inProduction = role === "cetak" && tab === "proses";
  const requested = typeof halaman === "string" ? Number(halaman) : 1;
  // Only offer filters for what the table shows.
  const showPayment = role !== "cetak";
  const showStatus = role !== "cetak" && role !== "designer";
  const filters = readTableFilters({ ...filterParams, bayar: showPayment ? filterParams.bayar : undefined, status: showStatus ? filterParams.status : undefined });
  const filtered = filterQuery(filters).size > 0;
  const isQueue = role !== "admin" || filtered;
  const page = isQueue && Number.isSafeInteger(requested) && requested > 0 && Number.isSafeInteger(requested * 20) ? requested : 1;
  const [{ view, metrics, jobs, hasNext, cursor, printQueueSize }, names, products] = await Promise.all([
    readDashboard(role, page, user.role === "photographer" ? user.id : null, inProduction, filters),
    user.role === "cetak" && !inProduction ? readRecentOperators() : [],
    role === "photographer" ? undefined : readFilterProducts(),
  ]);
  const files = role === "cetak" ? await readActiveFiles(jobs.flatMap((job) => job.memberIds)) : null;
  const queueTitle = inProduction ? "Sedang diproses" : view.queue;
  const pageUrl = (number: number) => {
    const query = filterQuery(filters);
    if (inProduction) query.set("tab", "proses");
    query.set("halaman", String(number));
    return `/dashboard/${role}?${query}`;
  };

  return (
    <>
      <WorkspaceHeader user={user} queueCursor={cursor} printQueueSize={printQueueSize} />
      <main className="page-wrap">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{view.title}</h1>
          {canCreateOrders(user.role) && <Link href="/pesanan/baru" className="action-primary">Pesanan baru</Link>}
          {user.role === "kasir" && <Link href="/scan" className="action-primary">{SCAN_LABEL.kasir}</Link>}
        </div>
        {user.role === "admin" && (
          <nav aria-label="Dasbor per peran" className="mt-5 flex flex-wrap gap-1.5">
            {DASHBOARD_ROLES.map((item) => (
              <Link key={item} href={`/dashboard/${item}`} aria-current={item === role ? "page" : undefined}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${item === role ? "bg-accent text-on-accent" : "text-muted hover:bg-paper hover:text-accent"}`}>
                {ROLE_LABEL[item]}
              </Link>
            ))}
          </nav>
        )}
        {metrics.length > 0 && <section aria-label="Ringkasan antrean" className="mt-6">
          <dl className={`grid grid-cols-1 gap-3 min-[390px]:grid-cols-2 sm:gap-4 ${metrics.length === 4 ? "lg:grid-cols-4" : "sm:grid-cols-3"}`}>
            {metrics.map(({ key, label, unit, value }) => {
              const target = metricFilter(role, key);
              const query = target && filterQuery(target).toString();
              const selected = query === filterQuery(filters).toString();
              return (
                <div key={key} className={`panel relative flex flex-col-reverse gap-1.5 px-4 py-4 sm:px-5 sm:py-5 ${
                  target ? "transition hover:-translate-y-0.5 hover:border-accent" : ""} ${selected ? "border-accent ring-1 ring-accent" : ""}`}>
                  <dt className="text-sm font-semibold text-muted">
                    {target ? <Link href={`/dashboard/${role}${selected ? "" : `?${query}`}`} scroll={false}
                      aria-current={selected ? "true" : undefined} className="after:absolute after:inset-0 after:rounded-2xl">{label}</Link> : label}
                  </dt>
                  <dd className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-3xl leading-none font-bold tracking-tight tabular-nums">{numberFormat.format(value)}</span>
                    <span className="text-sm text-muted">{unit}</span>
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>}
        {role === "cetak" && (
          <nav aria-label="Pekerjaan cetak" className="mt-7 flex flex-wrap gap-2">
            <Link href="/dashboard/cetak" aria-current={!inProduction ? "page" : undefined}
              className={!inProduction ? "action-primary" : "action-secondary"}>Antrean cetak</Link>
            <Link href="/dashboard/cetak?tab=proses" aria-current={inProduction ? "page" : undefined}
              className={inProduction ? "action-primary" : "action-secondary"}>Sedang diproses</Link>
          </nav>
        )}
        <section aria-labelledby="queue-heading" className={`panel overflow-hidden ${role === "cetak" ? "mt-3" : "mt-7"}`}>
          <h2 id="queue-heading" className="px-4 py-4 text-xl font-bold tracking-tight sm:px-5">{queueTitle}</h2>
          <TableFilter path={`/dashboard/${role}`} keep={inProduction ? { tab: "proses" } : undefined} filters={filters} products={products}
            payment={showPayment} status={showStatus} defaultSort="Urutan biasa" className="px-4 pb-4 sm:px-5" />
          {jobs.length === 0 ? (
            <p className="border-t border-line px-4 py-7 text-muted sm:px-5">{filtered ? "Tidak ada SK yang cocok dengan filter ini." : inProduction ? "Belum ada pekerjaan yang sedang diproses." : view.empty}</p>
          ) : (
            <table className="queue-table border-t border-line" aria-labelledby="queue-heading" role="table">
              <thead role="rowgroup"><tr role="row" className="text-sm text-muted">
                <th scope="col" role="columnheader">SK</th>
                <th scope="col" role="columnheader">Pelanggan</th>
                <th scope="col" role="columnheader">Jenis</th>
                <th scope="col" role="columnheader">{files ? "File produksi" : "Status"}</th>
                {files && <th scope="col" role="columnheader">{inProduction ? "Operator" : "Cetak"}</th>}
              </tr></thead>
              <tbody role="rowgroup">
                {jobs.map((job) => {
                  const active = job.memberIds.flatMap((id) => files?.get(id) ?? []);
                  return (
                  <tr key={job.id} role="row" className="click-row">
                    <th scope="row" role="rowheader" className="text-sm font-bold whitespace-nowrap text-accent">
                      {user.role === "cetak" ? job.id : <Link href={`/pesanan/${job.orderId}`} className="row-target hover:underline">{job.id}</Link>}
                    </th>
                    <td role="cell" className="font-medium break-words">
                      {job.customer}
                      <p className="mt-0.5 text-sm font-normal text-muted">{formatDate(job.createdAt)}</p>
                    </td>
                    <td role="cell" className="text-muted">
                      {job.product}{job.memberIds.length === 1 && job.option && ` · ${job.option}`} <span className="whitespace-nowrap">× {numberFormat.format(job.quantity)}</span>
                      {job.memberIds.length > 1 && <p className="text-sm">{job.memberIds.length} item</p>}
                    </td>
                    <td role="cell">
                      {files ? active?.length ? (
                        <ul className="grid gap-1 text-sm">{active.map((file) => <li key={file.id}>
                          {job.memberIds.length > 1 && `Item ${job.memberIds.indexOf(file.jobId) + 1} · `}<JobFileLink file={file} />
                        </li>)}</ul>
                      ) : <StatusBadge label={job.catalogKey === PHOTO_KEY ? "Tanpa file foto" : "Tanpa file"}
                        tone="neutral" /> : <QueueStatus job={job} role={role} />}
                    </td>
                    {files && (
                      <td role="cell">
                        {inProduction ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="wrap-anywhere">{job.printedBy ?? "—"}</span>
                            {user.role === "cetak" && job.catalogKey !== PHOTO_KEY && (
                              <Link href={`/sk/${job.id}/cetak?ulang=1`} prefetch={false}
                                aria-label={`Cetak ulang SK ${job.id}`} className="row-target action-secondary ml-auto whitespace-nowrap">
                                Cetak ulang SK
                              </Link>
                            )}
                          </div>
                        ) : user.role === "cetak" ? <OperatorPrint jobId={job.id} names={names} />
                          : <Link href={`/sk/${job.id}/cetak`} className="action-secondary whitespace-nowrap">Pratinjau SK</Link>}
                      </td>
                    )}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
        {(page > 1 || hasNext) && (
          <nav aria-label="Halaman antrean" className="mt-4 flex items-center justify-end gap-3">
            {page > 1 && <Link href={pageUrl(page - 1)} className="action-secondary">Sebelumnya</Link>}
            <span className="text-sm text-muted">Halaman {page}</span>
            {hasNext && <Link href={pageUrl(page + 1)} className="action-secondary">Berikutnya</Link>}
          </nav>
        )}
      </main>
    </>
  );
}
