import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { formatDate, formatRupiah, PAYMENT_METHOD, PAYMENT_STATUS, PRODUCTION_STATUS } from "@/lib/order-values";
import { formatOrderNumber, readNonnegativeInteger } from "@/lib/orders";

export const metadata: Metadata = { title: "Riwayat" };

const PAGE_SIZE = 25;
const eventLabels = {
  production_status: "Status produksi",
  payment_status: "Status pembayaran",
  print_sk: "Cetak SK",
  print_nota: "Cetak nota",
  admin_edit: "Koreksi admin",
} as const;
const valueLabels: Record<string, string> = { ...PRODUCTION_STATUS, ...PAYMENT_STATUS };
const detailLabels: Record<string, string> = {
  customerName: "Pelanggan", phoneNumber: "No. HP", product: "Jenis", option: "Subjenis", width: "Lebar",
  height: "Tinggi", unit: "Satuan", quantity: "Jumlah", designer: "Designer", operator: "Dicetak oleh",
  printedAt: "Waktu cetak", price: "Harga satuan", total: "Total nota", paid: "Dibayar", method: "Jenis pembayaran",
  notes: "Catatan", specifications: "Spesifikasi", discount: "Diskon",
};

type Row = {
  id: number; type: keyof typeof eventLabels; actor: string; date: number; orderId: number; customer: string;
  jobId: string | null; invoiceId: string | null; designer: string | null; lastOperator: string | null; catalogKey: string | null;
  enteredName: string | null; from: string | null; to: string | null; reason: string | null;
};
type Search = { q?: string | string[]; pesanan?: string | string[]; halaman?: string | string[] };

function linkToHistory(query: string, orderId: number | null, page: number) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (orderId) params.set("pesanan", String(orderId));
  if (page > 1) params.set("halaman", String(page));
  return params.size ? `/admin/riwayat?${params}` : "/admin/riwayat";
}

function decodeDetails(raw: string | null): Record<string, string | number | null> {
  try {
    const data: unknown = JSON.parse(raw ?? "{}");
    return data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, string | number | null> : {};
  } catch {
    return {};
  }
}

function detailValue(field: string, value: string | number | null) {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") {
    if (field === "printedAt") return formatDate(value);
    if (field === "price" || field === "total" || field === "paid" || field === "discount") return formatRupiah(value);
  }
  if (field === "method" && typeof value === "string" && Object.hasOwn(PAYMENT_METHOD, value)) {
    return PAYMENT_METHOD[value as keyof typeof PAYMENT_METHOD];
  }
  return String(value);
}

function EventValues({ entry }: { entry: Row }) {
  if (entry.type === "admin_edit") {
    const before = decodeDetails(entry.from);
    const after = decodeDetails(entry.to);
    return (
      <dl className="mt-2 grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
        {Object.entries(after).map(([field, value]) => (
          <div key={field} className="sm:contents">
            <dt className="font-semibold">{field === "designer" && entry.catalogKey === "foto" ? "Foto" : detailLabels[field] ?? field}</dt>
            <dd className="text-muted wrap-anywhere">{detailValue(field, before[field])} → {detailValue(field, value)}</dd>
          </div>
        ))}
      </dl>
    );
  }
  if (entry.type === "production_status" || entry.type === "payment_status") {
    return <p className="mt-2 text-sm font-semibold">
      {entry.from ? valueLabels[entry.from] ?? entry.from : "—"} → {entry.to ? valueLabels[entry.to] ?? entry.to : "—"}
    </p>;
  }
  if (entry.enteredName) return <p className="mt-2 text-sm font-semibold wrap-anywhere">
    Operator cetak {entry.enteredName}{entry.from && entry.from !== entry.enteredName && ` · Sebelumnya ${entry.from}`}
  </p>;
  return null;
}

export default async function HistoryPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireRole("admin");
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const orderId = typeof params.pesanan === "string" ? readNonnegativeInteger(params.pesanan) || null : null;
  const requested = typeof params.halaman === "string" ? Number(params.halaman) : 1;
  const page = requested > 0 && Number.isSafeInteger(requested) && Number.isSafeInteger(requested * PAGE_SIZE) ? requested : 1;
  const db = await getDatabase();
  const entries = await db.all(`SELECT h.id, h.event_type AS type, u.username AS actor, h.created_at AS date, h.order_id AS orderId,
      o.customer_name AS customer, h.job_id AS jobId, i.id AS invoiceId, j.designer_username AS designer, j.printed_by AS lastOperator,
      p.catalog_key AS catalogKey, h.entered_name AS enteredName, h.from_value AS "from", h.to_value AS "to", h.reason
    FROM history h JOIN users u ON u.id = h.actor_id JOIN orders o ON o.id = h.order_id
    LEFT JOIN jobs j ON j.id = h.job_id LEFT JOIN invoice_status i ON i.order_id = h.order_id
    LEFT JOIN product_types p ON p.id = j.product_type_id
    WHERE (? IS NULL OR h.order_id = ?) AND (
      ? = '' OR instr(lower(h.job_id), lower(?)) > 0 OR instr(lower(i.id), lower(?)) > 0 OR
      instr(lower(o.customer_name), lower(?)) > 0 OR instr(lower(u.username), lower(?)) > 0 OR
      instr(lower(j.designer_username), lower(?)) > 0 OR instr(lower(h.entered_name), lower(?)) > 0
    )
    ORDER BY h.created_at DESC, h.id DESC LIMIT ? OFFSET ?`,
    orderId, orderId, query, query, query, query, query, query, query, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE) as Row[];
  const hasNext = entries.length > PAGE_SIZE;

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Riwayat</h1>
      {orderId && <p className="mt-2 text-muted">Pesanan {formatOrderNumber(orderId)}</p>}
      <form action="/admin/riwayat" className="my-5 flex max-w-2xl flex-wrap items-end gap-2.5">
        {orderId && <input type="hidden" name="pesanan" value={orderId} />}
        <label className="grid min-w-48 flex-1 gap-1.5 text-sm font-semibold">
          Cari riwayat
          <input name="q" type="search" maxLength={120} defaultValue={query} placeholder="SKid, NotaID, pelanggan, atau nama" className="field-control" />
        </label>
        <button type="submit" className="action-secondary">Cari</button>
        {orderId && <Link href="/admin/riwayat" className="action-secondary">Semua riwayat</Link>}
        {!orderId && query && <Link href="/admin/riwayat" className="action-secondary">Reset</Link>}
      </form>
      <section className="panel" aria-label="Daftar riwayat">
        {entries.length ? (
          <ol className="divide-y divide-line">
            {entries.slice(0, PAGE_SIZE).map((entry) => (
              <li key={entry.id} className="click-row px-4 py-4 sm:px-5">
                <div className="flex flex-wrap items-start justify-between gap-1">
                  <h2 className="font-bold">
                    {entry.type === "admin_edit" && entry.reason?.startsWith("Revisi SK") ? "Revisi SK" :
                      entry.type === "admin_edit" && entry.reason?.startsWith("Edit nota ") ? "Edit nota" :
                      entry.type === "print_sk" && !entry.enteredName ? "Cetak ulang SK" : eventLabels[entry.type]}
                  </h2>
                  <time className="text-sm text-muted" dateTime={new Date(entry.date).toISOString()}>{formatDate(entry.date)}</time>
                </div>
                <p className="mt-1 text-sm text-muted wrap-anywhere">
                  <Link href={`/pesanan/${entry.orderId}`} className="row-target font-semibold text-accent hover:underline">
                    {entry.jobId ?? entry.invoiceId ?? `Pesanan ${formatOrderNumber(entry.orderId)}`} · {entry.customer}
                  </Link>
                  {" · Akun "}{entry.actor}
                </p>
                <EventValues entry={entry} />
                {entry.reason && <p className="mt-2 text-sm wrap-anywhere"><strong>Alasan</strong> {entry.reason}</p>}
                {entry.jobId && (
                  <p className="mt-2 text-sm text-muted wrap-anywhere">
                    {entry.catalogKey === "foto" ? "Foto" : "Designer"} SK {entry.designer ?? "—"} · Operator SK saat ini {entry.lastOperator ?? "—"}
                  </p>
                )}
              </li>
            ))}
          </ol>
        ) : <p className="p-5 text-muted">Belum ada riwayat untuk ditampilkan.</p>}
      </section>
      {(page > 1 || hasNext) && (
        <nav aria-label="Halaman riwayat" className="mt-4 flex items-center justify-end gap-3">
          {page > 1 && <Link href={linkToHistory(query, orderId, page - 1)} className="action-secondary">Sebelumnya</Link>}
          <span className="text-sm text-muted">Halaman {page}</span>
          {hasNext && <Link href={linkToHistory(query, orderId, page + 1)} className="action-secondary">Berikutnya</Link>}
        </nav>
      )}
    </>
  );
}
