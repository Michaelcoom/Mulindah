"use client";

import { useState } from "react";
import Link from "next/link";
import { AdminForm } from "@/components/admin-form";
import { RupiahInput } from "@/components/rupiah-input";
import { StatusBadge } from "@/components/status-badge";
import { editableDropdowns, PHOTO_KEY, productConfig, rateOptions, type CatalogField, type CustomField, type ProductRate } from "@/lib/catalog";
import type { Category, CatalogRate, PrintRate } from "@/lib/catalog-admin";
import type { ProductType } from "@/lib/orders";
import { formatRupiah } from "@/lib/order-values";
import { saveCategory, saveChoices, saveField, saveOption, savePrintRate, saveRate, saveType } from "./actions";

const labelStyle = "grid min-w-0 gap-1.5 text-sm font-semibold";
const summaryStyle = "cursor-pointer rounded py-2 text-sm font-semibold text-accent";
const sectionStyle = "grid gap-3 border-t border-line pt-4";

export function CatalogEditor({ products, categories, rates, printRates }: {
  products: ProductType[]; categories: Category[]; rates: CatalogRate[]; printRates: PrintRate[];
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const filtered = products.filter((p) => (!category || String(p.categoryId) === category)
    && [p.name, p.category, ...p.options.map((o) => o.name)].some((s) => s.toLowerCase().includes(query.trim().toLowerCase())))
    .sort((a, b) => a.name.localeCompare(b.name, "id"));

  return <>
    <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Jenis dan subjenis</h1>
    <p className="mt-2 text-sm text-muted">Kelola kategori, isian surat kerja, dan harga satuan. Perubahan harga berlaku untuk nota baru.
      Kosongkan harga agar Kasir dapat mengisinya. Rp0 berarti gratis.</p>
    <div className="mt-5 grid items-start gap-3 md:grid-cols-2">
      <details className="panel px-4 py-2">
        <summary className={summaryStyle}>Tambah dan edit kategori</summary>
        <div className="grid gap-3 py-3">
          <CategoryForm />
          {categories.map((entry) => <details key={entry.id} className="border-t border-line pt-1">
            <summary className={summaryStyle}>{entry.name}</summary>
            <CategoryForm category={entry} />
          </details>)}
        </div>
      </details>
      <details className="panel px-4 py-2">
        <summary className={summaryStyle}>Tambah jenis</summary>
        <div className="py-3"><TypeForm categories={categories} /></div>
      </details>
    </div>
    <section aria-label="Daftar jenis" className="mt-6 grid gap-3">
      <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <label className={labelStyle}>Cari produk
          <input type="search" className="field-control" placeholder="Jenis, subjenis, atau kategori" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className={labelStyle}>Filter kategori
          <select className="field-control" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Semua kategori</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <p className="py-2 text-sm text-muted" aria-live="polite">{filtered.length} jenis</p>
      </div>
      {filtered.map((product) => {
        const list = rates.filter((r) => r.productId === product.id);
        const formula = printRates.filter((r) => r.productId === product.id);
        const count = [...list, ...formula].filter((r) => r.unitPrice !== null).length;
        const expanded = open === product.id;
        return <article key={product.id} className="panel min-w-0 px-4 sm:px-5">
          <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : product.id)}
            className="flex w-full cursor-pointer items-center gap-3 py-3 text-left">
            <span className="min-w-0 flex-1 wrap-anywhere">
              <strong>{product.name}</strong>
              {!product.active && <span className="ml-2"><StatusBadge tone="neutral" label="Nonaktif" /></span>}
              <span className="mt-0.5 block text-xs text-muted">{product.category}{product.requiresDesign === 0 && " · Langsung ke cetak"}</span>
            </span>
            <span className="text-right text-sm font-semibold text-accent">
              {product.unitPrice != null && <span className="block">{formatRupiah(product.unitPrice)}</span>}
              {count > 0 ? `${count} aturan` : product.catalogKey === PHOTO_KEY ? "Ukuran foto" : product.unitPrice == null ? "Harga belum diatur" : ""}
            </span>
            <span aria-hidden="true">{expanded ? "−" : "+"}</span>
          </button>
          {expanded && <div className="grid min-w-0 gap-5 border-t border-line py-5">
            <TypeForm categories={categories} product={product} />
            {formula.length > 0 && <section className={sectionStyle}>
              <h2 className="text-lg font-bold">Tarif perhitungan otomatis</h2>
              <p className="text-sm text-muted">Kosongkan harga satuan jenis untuk memakai rumus. Harga tetap dari stok, subjenis,
                atau aturan harga didahulukan. Jika tarif kosong, Kasir mengisi harga saat membuat nota.</p>
              {formula.map((rate) => <details key={rate.code} className="border-t border-line">
                <summary className={summaryStyle}>
                  <span className="float-right ml-3 tabular-nums">{rate.unitPrice === null ? "Belum diatur" : formatRupiah(rate.unitPrice)}</span>
                  {rate.label}
                </summary>
                <AdminForm action={savePrintRate.bind(null, product.id, rate.code)} submit="Simpan tarif" compact>
                  <label className={labelStyle}>{rate.label} (Rp)
                    <RupiahInput name="unitPrice" defaultValue={rate.unitPrice ?? ""} placeholder="Belum diatur" />
                  </label>
                </AdminForm>
              </details>)}
            </section>}
            {product.catalogKey === PHOTO_KEY
              ? <Link className="font-semibold text-accent underline" href="/ukuran-foto">Kelola ukuran dan harga foto</Link>
              : <ProductSettings product={product} rates={list} />}
          </div>}
        </article>;
      })}
    </section>
  </>;
}

function CategoryForm({ category }: { category?: Category }) {
  return <AdminForm action={saveCategory.bind(null, category?.id ?? null)} submit={category ? "Simpan kategori" : "Tambah kategori"}
    resetOnSuccess={!category} compact>
    <label className={labelStyle}>Nama kategori{!category && " baru"}
      <input className="field-control" name="name" defaultValue={category?.name} required maxLength={80} />
    </label>
  </AdminForm>;
}

function BasicFields({ label, item }: { label: string; item?: { name: string; unitPrice?: number | null; active: number } }) {
  return <>
    <label className={labelStyle}>{label}
      <input name="name" defaultValue={item?.name} required maxLength={80} className="field-control" />
    </label>
    <label className={labelStyle}>Harga satuan (Rp)
      <RupiahInput name="unitPrice" defaultValue={item?.unitPrice ?? ""} placeholder="Harga belum diatur" />
    </label>
    <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
      <input name="active" type="checkbox" defaultChecked={item?.active !== 0} className="size-4 accent-accent" />
      Aktif untuk pesanan baru
    </label>
  </>;
}

function TypeForm({ product, categories }: { product?: ProductType; categories: Category[] }) {
  return <AdminForm action={saveType.bind(null, product?.id ?? null)} submit={product ? "Simpan jenis" : "Tambah jenis"} resetOnSuccess={!product}>
    <div className="grid items-end gap-3 sm:grid-cols-2">
      <label className={labelStyle}>Kategori
        <select className="field-control" name="category" required defaultValue={product?.categoryId ?? 1}>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <BasicFields label={product ? "Nama jenis" : "Nama jenis baru"} item={product} />
      {!product?.catalogKey && <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
        <input type="checkbox" name="dimensions" defaultChecked={product?.useDimensions === 1} /> Minta panjang, lebar, dan satuan
      </label>}
    </div>
    {!product && <p className="text-sm text-muted">Setelah disimpan, buka produk di daftar untuk menambah kolom dan harga pilihan.</p>}
  </AdminForm>;
}

function ProductSettings({ product, rates }: { product: ProductType; rates: ProductRate[] }) {
  const [editingRate, setEditingRate] = useState<number | null>(null);
  const fields = productConfig(product)!.fields.filter((f) => f.kind !== "stampColors");
  return <>
    <section className={sectionStyle}>
      <h2 className="text-lg font-bold">Kolom surat kerja</h2>
      <p className="text-sm text-muted">Gunakan dropdown untuk satu pilihan atau kotak centang untuk tambahan seperti perforasi.</p>
      {editableDropdowns(product.catalogKey).map((field) => <details key={field.key}>
        <summary className={summaryStyle}>{field.label} · Dropdown bawaan</summary>
        <AdminForm action={saveChoices.bind(null, product.id, field.key)} submit="Simpan pilihan" compact>
          <p className="text-sm text-muted">Pilihan bawaan · {field.options.join(", ")}</p>
          <label className={labelStyle}>Pilihan tambahan (satu per baris)
            <textarea className="field-control" name="choices" rows={3} defaultValue={product.choiceAdditions[field.key]?.join("\n")} />
          </label>
        </AdminForm>
      </details>)}
      {product.customFields.map((field) => <details key={field.id}>
        <summary className={summaryStyle}>{field.label} · {field.choices ? "Dropdown" : "Kotak centang"}{!field.active && " · Nonaktif"}</summary>
        <FieldForm productId={product.id} field={field} />
      </details>)}
      <details className="rounded-lg bg-surface px-3 py-1">
        <summary className={summaryStyle}>Tambah kolom</summary>
        <FieldForm productId={product.id} />
      </details>
    </section>
    <section className={sectionStyle}>
      <h2 className="text-lg font-bold">Harga berdasarkan pilihan</h2>
      <p className="text-sm text-muted">Harga varian stok dan subjenis didahulukan. Harga dengan kondisi paling spesifik berlaku, lalu jumlah minimum
        tertinggi. Jika sama, aturan terbaru dipakai. Biaya tambahan dijumlahkan per unit.</p>
      <details className="rounded-lg bg-surface px-3 py-1">
        <summary className={summaryStyle}>Tambah aturan harga</summary>
        <RateForm productId={product.id} fields={fields} />
      </details>
      <div className="divide-y divide-line">
        {rates.map((r) => <details key={r.id} className="py-1" open={editingRate === r.id}>
          <summary className={summaryStyle} onClick={(event) => {
            event.preventDefault();
            setEditingRate(editingRate === r.id ? null : r.id);
          }}>
            <span className="float-right ml-3 tabular-nums">{r.unitPrice === null ? "Harga belum diatur" : (r.extra ? "+ " : "") + formatRupiah(r.unitPrice)}</span>
            {Object.entries(r.conditions).map(([key, value]) => {
              const field = fields.find((f) => f.key === key);
              const label = field?.label ?? "Kolom nonaktif";
              return typeof value === "boolean" ? (value ? label : "Tanpa " + label) : label + " " + value;
            }).join(" · ") || "Semua pilihan"}
            {r.minimum > 1 && <span className="text-muted"> · Mulai {r.minimum} unit</span>}
          </summary>
          {editingRate === r.id && <RateForm productId={product.id} fields={fields} rate={r} />}
        </details>)}
      </div>
    </section>
    <details className="border-t border-line pt-3">
      <summary className={summaryStyle}>Subjenis ({product.options.length})</summary>
      <div className="grid gap-5 py-3">
        {[...product.options, undefined].map((option) => <AdminForm key={option?.id ?? "new"}
          action={saveOption.bind(null, product.id, option?.id ?? null)} submit={option ? "Simpan subjenis" : "Tambah subjenis"} resetOnSuccess={!option} compact>
          <div className="grid items-end gap-3 sm:grid-cols-3"><BasicFields label={option ? "Nama subjenis" : "Nama subjenis baru"} item={option} /></div>
        </AdminForm>)}
      </div>
    </details>
  </>;
}

function FieldForm({ productId, field }: { productId: number; field?: CustomField }) {
  const [kind, setKind] = useState(field?.choices === null ? "check" : "choice");
  return <div className="pb-3">
    <AdminForm action={saveField.bind(null, productId, field?.id ?? null)} submit={field ? "Simpan kolom" : "Tambah kolom"} resetOnSuccess={!field} compact>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={labelStyle}>Nama kolom<input className="field-control" name="label" defaultValue={field?.label} required maxLength={80} /></label>
        <label className={labelStyle}>Jenis isian
          <select className="field-control" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="choice">Dropdown</option><option value="check">Kotak centang</option>
          </select>
        </label>
        {kind === "choice" && <label className={labelStyle}>Pilihan (satu per baris)
          <textarea className="field-control" name="choices" rows={3} required defaultValue={field?.choices?.join("\n")} />
        </label>}
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" name="active" defaultChecked={field?.active !== 0} /> Aktif untuk pesanan baru
        </label>
      </div>
    </AdminForm>
  </div>;
}

function RateForm({ productId, fields, rate }: { productId: number; fields: CatalogField[]; rate?: ProductRate }) {
  const stale = Object.keys(rate?.conditions ?? {}).some((key) => !fields.some((f) => f.key === key));
  if (stale) return <p className="text-sm text-muted">Aktifkan kembali kolom terkait untuk mengedit aturan ini.</p>;
  return <div className="py-3">
    <AdminForm action={saveRate.bind(null, productId, rate?.id ?? null)} submit={rate ? "Simpan harga" : "Tambah harga"} resetOnSuccess={!rate} compact>
      <p className="text-sm text-muted">Isi hanya kondisi yang memengaruhi harga. Biarkan lainnya kosong.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map((field) => {
          const options = rateOptions(field);
          const value = String(rate?.conditions[field.key] ?? "");
          const name = "match:" + field.key;
          return <label key={field.key} className={labelStyle}>{field.label}
            {options ? <select className="field-control" name={name} defaultValue={value}>
              <option value="">Semua</option>
              {options.map((o) => <option key={o} value={o}>{field.kind === "check" ? (o === "true" ? "Ya" : "Tidak") : o}</option>)}
            </select> : <input className="field-control" name={name} placeholder="Semua" defaultValue={value}
              type={field.kind === "integer" ? "number" : "text"} min={1} maxLength={160} />}
          </label>;
        })}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={labelStyle}>Berlaku mulai (unit)
          <input className="field-control" type="number" min={1} name="minimum" required defaultValue={rate?.minimum ?? 1} />
        </label>
        <label className={labelStyle}>Jenis harga
          <select className="field-control" name="pricing" defaultValue={rate?.extra ? "extra" : "base"}>
            <option value="base">Harga satuan</option><option value="extra">Biaya tambahan</option>
          </select>
        </label>
        <label className={labelStyle}>Nominal per unit (Rp)
          <RupiahInput name="unitPrice" defaultValue={rate?.unitPrice ?? ""} placeholder="Harga belum diatur" />
        </label>
      </div>
    </AdminForm>
  </div>;
}
