import Form from "next/form";
import Link from "next/link";
import { FilterBar } from "@/components/filter-bar";
import { filterQuery, PAYMENT_FILTER, PAYMENT_GROUPS, SORT_FILTER, STATUS_FILTER, type TableFilters } from "@/lib/table-filters";

const QUICK_PAYMENTS = ["tanpa_nota", "dibayar", "bon_spesial", "hutang"] as const;
const dates = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "UTC" });

function Select({ name, label, value, empty, options }: {
  name: string; label: string; value?: string; empty?: string; options: [string, string][];
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
      {label}
      <select name={name} defaultValue={value ?? ""} className="field-control">
        {empty && <option value="">{empty}</option>}
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </label>
  );
}

// next/form and Link keep the page open, so the queue sound stays on after filtering.
export function TableFilter({ path, keep = {}, search, filters, products, payment, status, defaultSort, className = "" }: {
  path: string; keep?: Record<string, string>; search?: string; filters: TableFilters; products?: { id: number; name: string }[];
  payment?: boolean; status?: boolean; defaultSort?: string; className?: string;
}) {
  function url(change: TableFilters) {
    const params = new URLSearchParams([...Object.entries(keep), ...filterQuery({ ...filters, ...change })]);
    if (search) params.set("q", search);
    return params.size ? `${path}?${params}` : path;
  }
  const applied = filterQuery(filters);
  const reset = new URLSearchParams(keep);
  const { bayar, jenis, dari, sampai, urut } = filters;
  const paymentLabels = { ...PAYMENT_FILTER, ...PAYMENT_GROUPS };
  const quickPayment = QUICK_PAYMENTS.some((value) => value === bayar);
  // Every active filter without a quick button stays visible and can be removed on its own.
  const active: [keyof TableFilters, string][] = [];
  if (bayar && !quickPayment) active.push(["bayar", paymentLabels[bayar]]);
  if (filters.status && filters.status !== "selesai") active.push(["status", STATUS_FILTER[filters.status]]);
  if (jenis) active.push(["jenis", products?.find(({ id }) => String(id) === jenis)?.name ?? "Jenis"]);
  if (dari) active.push(["dari", `Dari ${dates.format(Date.parse(dari))}`]);
  if (sampai) active.push(["sampai", `Sampai ${dates.format(Date.parse(sampai))}`]);
  if (urut) active.push(["urut", SORT_FILTER[urut]]);

  const chips = <>
    {payment && QUICK_PAYMENTS.map((value) => (
      <Link key={value} href={url({ bayar: bayar === value ? undefined : value })} scroll={false}
        aria-current={bayar === value ? "true" : undefined} className="chip">{PAYMENT_FILTER[value]}</Link>
    ))}
    {status && <Link href={url({ status: filters.status === "selesai" ? undefined : "selesai" })} scroll={false}
      aria-current={filters.status === "selesai" ? "true" : undefined} className="chip">{STATUS_FILTER.selesai}</Link>}
    {active.map(([key, label]) => (
      <Link key={key} href={url({ [key]: undefined })} scroll={false} aria-label={`Hapus filter ${label}`} aria-current="true" className="chip">
        {label} <span aria-hidden="true">×</span>
      </Link>
    ))}
    {(applied.size > 0 || search) && <Link href={reset.size ? `${path}?${reset}` : path} scroll={false}
      className="px-2 py-1.5 text-sm font-semibold text-accent hover:underline">Reset</Link>}
  </>;

  return (
    <div className={`grid gap-3 ${className}`}>
      {search !== undefined && (
        <Form key={search} action={path} scroll={false} role="search" className="flex gap-2">
          {[...applied].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <input type="search" name="q" defaultValue={search} aria-label="Cari pesanan" placeholder="Cari nama, NotaID, atau SKid"
            maxLength={120} className="field-control" />
          <button type="submit" className="action-secondary">Cari</button>
        </Form>
      )}
      <FilterBar key={applied.toString()} chips={chips}>
        <Form action={path} scroll={false} className="grid grid-cols-2 items-end gap-3 pt-1 sm:grid-cols-3">
          {Object.entries(keep).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          {search && <input type="hidden" name="q" value={search} />}
          {payment && <Select name="bayar" label="Pembayaran" value={bayar} empty="Semua" options={Object.entries(paymentLabels)
            .filter(([key]) => Object.hasOwn(PAYMENT_FILTER, key) || key === bayar)} />}
          {status && <Select name="status" label="Status SK" value={filters.status} empty="Semua" options={Object.entries(STATUS_FILTER)} />}
          {products && <Select name="jenis" label="Jenis" value={jenis} empty="Semua"
            options={products.map(({ id, name }) => [String(id), name])} />}
          <label className="grid min-w-0 gap-1.5 text-sm font-semibold">Dari tanggal
            <input type="date" name="dari" defaultValue={dari} className="field-control" />
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-semibold">Sampai tanggal
            <input type="date" name="sampai" defaultValue={sampai} className="field-control" />
          </label>
          <Select name="urut" label="Urutkan" value={urut} empty={defaultSort} options={Object.entries(SORT_FILTER)} />
          <button type="submit" className="action-primary col-span-full justify-self-start">Terapkan</button>
        </Form>
      </FilterBar>
    </div>
  );
}
