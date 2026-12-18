"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { StatusBadge } from "@/components/status-badge";
import type { StockItem } from "@/lib/inventory";
import { formatRupiah } from "@/lib/order-values";
import { formatStock, stockStatus, stockVariants, type StockProduct } from "@/lib/stock-values";
import { StockDialog, type StockEditor } from "./stock-dialog";

const filters = ["Semua produk", "Minus", "Habis", "Menipis", "Nonaktif"] as const;

export function StockList({ items, products }: { items: StockItem[]; products: StockProduct[] }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [filter, setFilter] = useState<typeof filters[number]>("Semua produk");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [editor, setEditor] = useState<StockEditor | null>(null);
  const [message, setMessage] = useState("");
  const categories = [...new Set(items.map((item) => item.category).filter(Boolean))].sort();
  // Correcting an old SK can change the balance of a disabled product.
  const listed = items.filter((item) => item.active || item.balance !== 0);
  const counts = {
    "Semua produk": listed.length,
    Minus: listed.filter((item) => item.balance < 0).length,
    Menipis: listed.filter((item) => stockStatus(item.balance, item.minimum) === "Menipis").length,
    Habis: listed.filter((item) => !item.balance).length,
    Nonaktif: items.filter((item) => !item.active).length,
  };
  const visible = (filter === "Nonaktif" ? items.filter((item) => !item.active) : listed).filter((item) => {
    if (filter !== "Semua produk" && filter !== "Nonaktif" && stockStatus(item.balance, item.minimum) !== filter) return false;
    return (!category || item.category === category) && item.name.toLowerCase().includes(query.toLowerCase().trim());
  });

  function close(result?: string) {
    if (result && (editor?.action === "create" || editor?.action === "edit")) {
      setFilter("Semua produk");
      setCategory("");
      setQuery("");
    }
    setEditor(null);
    setMessage(result ?? "");
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Stok produk jadi</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/stok/riwayat" className="action-secondary">Riwayat stok</Link>
          <a className="action-secondary" href="/stok/unduh" download>Unduh Excel</a>
          <button className="action-primary" onClick={() => setEditor({ action: "create" })}>+ Tambah produk</button>
        </div>
      </div>
      <p className="mt-3 text-sm text-muted">
        Stok produk aktif berkurang saat SK selesai. SK tetap bisa selesai jika stok kurang. Saldo negatif muncul di Minus.
      </p>
      {message && <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm font-semibold wrap-anywhere text-emerald-900">{message}</p>}
      <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-5 sm:gap-4" aria-label="Filter status" role="group">
        {filters.map((label) => (
          <button key={label} aria-pressed={filter === label} onClick={() => setFilter(label)}
            className="panel cursor-pointer p-3 text-left hover:border-accent aria-pressed:border-accent aria-pressed:ring-1 aria-pressed:ring-accent sm:p-4">
            <span className="block text-sm font-semibold text-muted">{label}</span>
            <span className={`mt-1 block text-2xl font-bold tabular-nums ${(label === "Habis" || label === "Minus") && counts[label] ? "text-red-800" :
              label === "Menipis" && counts[label] ? "text-amber-800" : ""}`}>{counts[label]}</span>
          </button>
        ))}
      </div>
      <section className="panel mt-5" aria-label="Daftar produk">
        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-[1fr_14rem_auto] sm:px-5">
          <input type="search" className="field-control" placeholder="Cari produk atau varian" aria-label="Cari produk atau varian"
            value={query} onChange={(event) => setQuery(event.target.value)} />
          <select className="field-control" aria-label="Filter jenis produk" value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">Semua jenis</option>
            {categories.map((name) => <option key={name}>{name}</option>)}
          </select>
          <button className="action-secondary" disabled={refreshing} onClick={() => {
            setMessage("");
            startRefresh(() => router.refresh());
          }}>
            {refreshing ? "Memuat…" : "Refresh"}
          </button>
        </div>
        <ul className="divide-y divide-line">
          {visible.map((item) => {
            const status = stockStatus(item.balance, item.minimum);
            return (
              <li className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] sm:items-center sm:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_auto]" key={item.id}>
                <div className="min-w-0 wrap-anywhere">
                  <h2 className="text-lg font-bold">{item.name}</h2>
                  {item.unitPrice != null && <p className="text-sm font-semibold">{formatRupiah(item.unitPrice)} per unit SK</p>}
                  {!item.variant && stockVariants(products.find((p) => p.id === item.productId)?.catalogKey ?? null).length > 0 &&
                    <p className="text-sm text-muted">Semua varian tanpa stok khusus</p>}
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span className="text-muted">{formatStock(item.perUnit)} per unit SK</span>
                    <Link href={`/stok/riwayat?barang=${item.id}`} className="font-semibold text-accent hover:underline">Riwayat</Link>
                    <button className="cursor-pointer font-semibold text-accent hover:underline"
                      onClick={() => setEditor({ action: "edit", item })}>Edit</button>
                  </div>
                </div>
                <div className="min-w-0 wrap-anywhere tabular-nums">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className={item.balance < 0 ? "text-red-800" : ""}>{formatStock(item.balance, item.unit)}</strong>
                    {!item.active && <StatusBadge label="Nonaktif" />}
                    {(!!item.active || item.balance !== 0) && (status === "Habis" || status === "Minus"
                      ? <span className="rounded-md bg-red-100 px-2.5 py-1 text-sm font-semibold text-red-800">{status}</span>
                      : <StatusBadge label={status} tone={status === "Aman" ? "success" : "warning"} />)}
                  </div>
                  <p className="mt-1 text-sm text-muted">Minimum {formatStock(item.minimum, item.unit)}</p>
                </div>
                {!!item.active && <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-1">
                  <button className="action-secondary" onClick={() => setEditor({ action: "opname", item })}>Ganti stok</button>
                  <button className="action-primary" onClick={() => setEditor({ action: "masuk", item })}>Stok masuk</button>
                </div>}
              </li>
            );
          })}
        </ul>
        {!visible.length && <p className="px-5 py-9 text-center text-muted">
          {!items.length ? "Pilih Tambah produk untuk mencatat stok awal dan mengatur pengurangan per unit SK."
            : "Tidak ada produk yang sesuai dengan filter."}
        </p>}
      </section>
      {editor && <StockDialog editor={editor} close={close} products={products} />}
    </>
  );
}
