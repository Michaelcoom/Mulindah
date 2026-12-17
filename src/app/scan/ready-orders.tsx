"use client";

import { useEffect, useState } from "react";
import { formatDate } from "@/lib/order-values";
import { listReadyJobs } from "./actions";

export function ReadyOrders() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Awaited<ReturnType<typeof listReadyJobs>>>();
  const [error, setError] = useState(false);

  useEffect(() => {
    let stopped = false;
    let timer: number;
    async function refresh() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      try {
        const next = await listReadyJobs(search, page);
        if (stopped) return;
        if (!next.jobs.length && page > 1) setPage(page - 1);
        else setResult(next);
        setError(false);
      } catch {
        if (!stopped) setError(true);
      } finally {
        if (!stopped) timer = window.setTimeout(refresh, 20000);
      }
    }
    function reset() {
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, 0);
    }
    timer = window.setTimeout(refresh, search ? 250 : 0);
    function showLatest() {
      if (!search && page === 1) reset();
      else {
        setSearch("");
        setPage(1);
      }
    }
    window.addEventListener("pickup-ready", showLatest);
    document.addEventListener("visibilitychange", reset);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener("pickup-ready", showLatest);
      document.removeEventListener("visibilitychange", reset);
    };
  }, [page, search]);

  return (
    <section className="panel mt-6" aria-labelledby="ready-heading">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <h2 id="ready-heading" className="text-xl font-bold">Siap diambil{result && ` (${result.total})`}</h2>
        <input type="search" aria-label="Cari SK siap diambil" placeholder="Cari nama atau nomor SK" maxLength={120}
          className="field-control sm:max-w-68" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
      </div>
      {error && <p role="alert" className="form-error">Daftar belum diperbarui. Mencoba lagi…</p>}
      {result ? result.jobs.length ? (
        <ul className="divide-y divide-line border-t border-line">
          {result.jobs.map((job) => (
            <li className="flex flex-wrap items-center justify-between gap-2 p-4" key={job.id}>
              <div className="min-w-0">
                <p className="font-bold wrap-anywhere">{job.customer}</p>
                <p className="mt-1 text-sm text-muted">{job.id} · {job.product} × {job.quantity}</p>
              </div>
              <time className="text-sm text-muted" dateTime={new Date(job.readyAt).toISOString()}>{formatDate(job.readyAt)}</time>
            </li>
          ))}
        </ul>
      ) : <p className="p-4 text-muted">{search ? "SK tidak ditemukan." : "Belum ada SK yang siap diambil."}</p>
        : <p className="p-4 text-muted">Memuat daftar…</p>}
      {result && (page > 1 || result.hasNext) && (
        <div className="flex flex-wrap items-center justify-end gap-3 p-4">
          <button className="action-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Sebelumnya</button>
          <span className="text-sm">Halaman {page}</span>
          <button className="action-secondary" disabled={!result.hasNext} onClick={() => setPage(page + 1)}>Berikutnya</button>
        </div>
      )}
    </section>
  );
}
