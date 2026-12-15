import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JobFileLink } from "@/components/job-file-links";
import { PaymentBadge, StatusBadge } from "@/components/status-badge";
import { WorkspaceHeader } from "@/components/workspace-header";
import { requireRole } from "@/lib/auth";
import { readDashboard, readPrintQueueCursor } from "@/lib/dashboard";
import { isApproved, PRODUCTION_STATUS } from "@/lib/order-values";
import { readActiveFiles, readRecentOperators } from "@/lib/production";
import { isRole, ROLE_LABEL, ROLES, type Role } from "@/lib/roles";
import { OperatorPrint } from "./operator-print";
import { PrintQueueSound } from "./print-queue-sound";

type PageProps = { params: Promise<{ role: string }>; searchParams: Promise<{ halaman?: string | string[] }> };
type Job = Awaited<ReturnType<typeof readDashboard>>["jobs"][number];

const numberFormat = new Intl.NumberFormat("id-ID");

export const metadata: Metadata = { title: "Dasbor" };

function QueueStatus({ job, role }: { job: Job; role: Role }) {
  if (role === "designer") {
    const approved = isApproved(job.paymentStatus);
    return approved ? <StatusBadge label="Siap desain" tone="active" /> : <StatusBadge label="Menunggu persetujuan" tone="warning" />;
  }

  return (
    <div className="flex flex-wrap gap-2">
      <StatusBadge label={PRODUCTION_STATUS[job.productionStatus]} tone={job.productionStatus === "selesai" ? "success" : "active"} />
      <PaymentBadge status={job.paymentStatus} />
    </div>
  );
}

export default async function RoleDashboard({ params, searchParams }: PageProps) {
  const { role } = await params;
  if (!isRole(role)) notFound();
  const user = await requireRole("admin", role);
  const { halaman } = await searchParams;
  const requested = typeof halaman === "string" ? Number(halaman) : 1;
  const isQueue = role === "designer" || role === "cetak";
  const page = isQueue && Number.isSafeInteger(requested) && requested > 0 && Number.isSafeInteger(requested * 20) ? requested : 1;
  const printQueueCursor = user.role === "cetak" ? await readPrintQueueCursor() : null;
  const { view, metrics, jobs, hasNext } = await readDashboard(role, page);
  const files = role === "cetak" ? await readActiveFiles(jobs.map((job) => job.id)) : null;
  const names = user.role === "cetak" ? await readRecentOperators() : [];

  return (
    <>
      <WorkspaceHeader user={user} />
      <main className="page-wrap">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{view.title}</h1>
          {user.role === "designer" && <Link href="/pesanan/baru" className="action-primary">Pesanan baru</Link>}
          {(user.role === "cetak" || user.role === "kasir") && <Link href="/scan" className="action-primary">Scan SK</Link>}
        </div>
        {printQueueCursor !== null && <PrintQueueSound key={user.id} initialCursor={printQueueCursor} />}
        {user.role === "admin" && (
          <nav aria-label="Dasbor per peran" className="mt-5 flex flex-wrap gap-1.5">
            {ROLES.map((item) => (
              <Link key={item} href={`/dashboard/${item}`} aria-current={item === role ? "page" : undefined}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${item === role ? "bg-accent text-white" : "text-muted hover:bg-paper hover:text-accent"}`}>
                {ROLE_LABEL[item]}
              </Link>
            ))}
          </nav>
        )}
        <section aria-label="Ringkasan antrean" className="mt-6">
          <dl className={`grid grid-cols-1 gap-3 min-[390px]:grid-cols-2 sm:gap-4 ${metrics.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
            {metrics.map(({ key, label, unit, value }) => (
              <div key={key} className="panel flex flex-col-reverse gap-1.5 px-4 py-4 sm:px-5 sm:py-5">
                <dt className="text-sm font-semibold text-muted">{label}</dt>
                <dd className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-3xl leading-none font-bold tracking-tight tabular-nums">{numberFormat.format(value)}</span>
                  <span className="text-sm text-muted">{unit}</span>
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="queue-heading" className="panel mt-7 overflow-hidden">
          <h2 id="queue-heading" className="px-4 py-4 text-xl font-bold tracking-tight sm:px-5">{view.queue}</h2>
          {jobs.length === 0 ? (
            <p className="border-t border-line px-4 py-7 text-muted sm:px-5">{view.empty}</p>
          ) : (
            <table className="queue-table border-t border-line" aria-labelledby="queue-heading" role="table">
              <thead role="rowgroup"><tr role="row" className="text-sm text-muted">
                <th scope="col" role="columnheader">SK</th>
                <th scope="col" role="columnheader">Pelanggan</th>
                <th scope="col" role="columnheader">Jenis</th>
                <th scope="col" role="columnheader">{files ? "File produksi" : "Status"}</th>
                {files && <th scope="col" role="columnheader">Cetak</th>}
              </tr></thead>
              <tbody role="rowgroup">
                {jobs.map((job) => {
                  const active = files?.get(job.id);
                  return (
                  <tr key={job.id} role="row">
                    <th scope="row" role="rowheader" className="text-sm font-bold whitespace-nowrap text-accent">
                      {user.role === "cetak" ? job.id : <Link href={`/pesanan/${job.orderId}`} className="hover:underline">{job.id}</Link>}
                    </th>
                    <td role="cell" className="font-medium break-words">{job.customer}</td>
                    <td role="cell" className="text-muted">
                      {job.product}{job.option && ` · ${job.option}`} <span className="whitespace-nowrap">× {numberFormat.format(job.quantity)}</span>
                    </td>
                    <td role="cell">
                      {files ? active?.length ? (
                        <ul className="grid gap-1 text-sm">{active.map((file) => <li key={file.id}><JobFileLink file={file} /></li>)}</ul>
                      ) : <StatusBadge label={job.requiresDesign ? "File belum ada" : "Tanpa file foto"}
                        tone={job.requiresDesign ? "warning" : "neutral"} /> : <QueueStatus job={job} role={role} />}
                    </td>
                    {files && (
                      <td role="cell">
                        {user.role === "cetak" ? <OperatorPrint jobId={job.id} names={names} />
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
            {page > 1 && <Link href={`/dashboard/${role}?halaman=${page - 1}`} className="action-secondary">Sebelumnya</Link>}
            <span className="text-sm text-muted">Halaman {page}</span>
            {hasNext && <Link href={`/dashboard/${role}?halaman=${page + 1}`} className="action-secondary">Berikutnya</Link>}
          </nav>
        )}
      </main>
    </>
  );
}
