import Form from "next/form";
import Link from "next/link";
import type { ReactNode } from "react";
import { filterQuery, PAYMENT_FILTER, SORT_FILTER, STATUS_FILTER, type TableFilters } from "@/lib/table-filters";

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

// next/form keeps the page open, so the queue sound stays on after filtering.
export function TableFilter({ action, reset, filters, products, payment, status, defaultSort, className = "", children }: {
  action: string; reset?: string | false; filters: TableFilters; products?: { id: number; name: string }[];
  payment?: boolean; status?: boolean; defaultSort?: string; className?: string; children?: ReactNode;
}) {
  return (
    <Form key={`${reset}|${filterQuery(filters)}`} action={action} className={`grid gap-3 ${className}`}>
      {children}
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
        {payment && <Select name="bayar" label="Pembayaran" value={filters.bayar} empty="Semua" options={Object.entries(PAYMENT_FILTER)} />}
        {status && <Select name="status" label="Status SK" value={filters.status} empty="Semua" options={Object.entries(STATUS_FILTER)} />}
        {products && <Select name="jenis" label="Jenis" value={filters.jenis} empty="Semua"
          options={products.map(({ id, name }) => [String(id), name])} />}
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">Dari tanggal
          <input type="date" name="dari" defaultValue={filters.dari} className="field-control" />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">Sampai tanggal
          <input type="date" name="sampai" defaultValue={filters.sampai} className="field-control" />
        </label>
        <Select name="urut" label="Urutkan" value={filters.urut ?? (defaultSort ? undefined : "terbaru")} empty={defaultSort}
          options={Object.entries(SORT_FILTER)} />
      </div>
      <div className="flex flex-wrap gap-2.5">
        <button type="submit" className="action-primary">Terapkan</button>
        {reset && <Link href={reset} className="action-secondary">Reset</Link>}
      </div>
    </Form>
  );
}
