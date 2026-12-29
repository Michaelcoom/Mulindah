"use client";

import { useId } from "react";
import type { CatalogValues, PhotoPrint } from "@/lib/catalog";
import { formatRupiah, lineTotal } from "@/lib/order-values";
import { BACKGROUND_COLORS, EDIT_PRICES, extraSessionSizes, hasBackgroundEdit, INCLUDED_PRINTS, invoiceQuantity,
  PAS_PRICES, photoEdits, PRINT_PRICES, print4RPrice, quotePhoto, SESSION_PRICES, togglePhotoEdit, type PhotoSize } from "@/lib/photo";

type Choice = { label: string; price?: number; hint?: string };

function priced(prices: Record<string, number>): Choice[] {
  return Object.entries(prices).map(([label, price]) => ({ label, price }));
}

function Choices({ title, choices, value, select }: {
  title: string; choices: Choice[]; value: string | boolean | string[]; select: (value: string) => void;
}) {
  const name = useId();
  const multiple = Array.isArray(value);
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 font-semibold">{title}</legend>
      <div className={`grid gap-2 ${choices.length === 2 ? "grid-cols-2" : choices.length === 3 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-3"}`}>
        {choices.map(({ label, price, hint }, index) => (
          <label key={label} className="relative flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-lg border border-line px-1 py-2 text-center wrap-anywhere hover:border-accent has-checked:border-accent has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
            <span className="flex items-center gap-1.5 font-semibold">
              <input type={multiple ? "checkbox" : "radio"} className={multiple ? "size-4 shrink-0 accent-accent" : "sr-only"}
                name={name} required={!multiple || (!value.length && index === 0)} checked={multiple ? value.includes(label) : value === label}
                value={label} onChange={() => select(label)} />
              {label}
            </span>
            {hint && <span className="text-xs">{hint}</span>}
            {price != null && <span className="tabular-nums">{formatRupiah(price)}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function SizeSelect({ choices, value, select }: { choices: Choice[]; value: string | boolean; select: (size: string) => void }) {
  return (
    <label className="grid min-w-0 gap-1.5 font-semibold">Ukuran
      <select className="field-control" required value={String(value ?? "")} onChange={(event) => select(event.target.value)}>
        <option value="">Pilih ukuran</option>
        {choices.map(({ label, price }) => (
          <option key={label} value={label}>{label}{price != null && label !== value && ` · ${formatRupiah(price)}`}</option>
        ))}
      </select>
    </label>
  );
}

function PrintSubtotal({ price, count }: { price?: number; count: string }) {
  if (price == null || !/^\d+$/.test(count) || Number(count) < 1) return null;
  const subtotal = price * Number(count);
  if (!Number.isSafeInteger(subtotal)) return null;
  return (
    <p className="flex basis-full justify-between text-sm text-muted tabular-nums">
      <span>{count} × {formatRupiah(price)}</span>
      <span>{formatRupiah(subtotal)}</span>
    </p>
  );
}

export function PhotoFields({ sizes, values, photoPrints, quantity, onChange }: {
  sizes: PhotoSize[]; values: CatalogValues; photoPrints?: PhotoPrint[]; quantity: string;
  onChange: (values: CatalogValues, prints: PhotoPrint[] | undefined, quantity: string) => void;
}) {
  const { category, service, size, speed } = values;
  const edits = category === "Edit" ? photoEdits(service) : [];
  const session = category === "Foto";
  const printing = category === "Cetak Foto";
  const pas = session && service === "Pas Foto";
  const includes4R = session && (service === "Foto Gaya" || service === "Foto Group");
  const rate4R = print4RPrice(sizes);
  const smallPrint = printing && service === "Pas Foto";
  const rows = photoPrints ?? (includes4R ? [] : [{ size: String(size ?? ""), count: quantity }]);
  const quote = quotePhoto(sizes, values, photoPrints);
  const total = quote && /^\d+$/.test(quantity)
    ? lineTotal(quote.unitPrice, invoiceQuantity({ specifications: quote.specifications, quantity: Number(quantity) })) : null;
  const breakdown = quote?.session;
  const rate = speed === "Express" || speed === "Reguler" ? PRINT_PRICES[speed] : null;
  const choices = (includes4R ? extraSessionSizes(sizes) : sizes.filter((entry) => entry.service === service))
    .map(({ name, unitPrice }) => ({ label: name, price: unitPrice ?? undefined }));
  function selectService(next: string) {
    const prints = session && next === "Pas Foto" ? [{ size: "", count: String(INCLUDED_PRINTS) }] : undefined;
    onChange({ category, service: next, ...(next === "Foto Gaya" ? { people: "1" } : {}) }, prints, "1");
  }
  function changeRows(next: PhotoPrint[]) {
    if (includes4R) return onChange(values, next.length ? next : undefined, quantity);
    if (pas) return onChange(values, next, "1");
    // Keep single-size SKs in their original per-print format.
    if (next.length === 1) return onChange({ ...values, size: next[0].size }, undefined, next[0].count);
    const shared = { ...values };
    delete shared.size;
    onChange(shared, next, String(next.reduce((sum, row) => sum + Number(row.count), 0)));
  }
  function changeRow(index: number, update: Partial<PhotoPrint>) {
    changeRows(rows.map((row, i) => i === index ? { ...row, ...update } : row));
  }

  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <Choices title="Kategori" choices={[{ label: "Edit" }, { label: "Foto" }, { label: "Cetak Foto" }]}
        value={category} select={(next) => onChange({ category: next }, undefined, "1")} />
      {category === "Edit" && <Choices title="Jenis edit (bisa pilih lebih dari satu)" choices={priced(EDIT_PRICES)} value={edits}
        select={(name) => onChange(togglePhotoEdit(values, name), undefined, quantity)} />}
      {hasBackgroundEdit(edits) && <fieldset className="min-w-0">
        <legend className="mb-1.5 font-semibold">Warna latar (opsional)</legend>
        <div className="grid grid-cols-5 gap-1 sm:gap-2">
          {Object.entries(BACKGROUND_COLORS).map(([label, color]) => (
            <button key={label} type="button" aria-pressed={values.backgroundColor === label}
              className="flex min-h-11 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-line py-2 text-xs font-semibold hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent sm:flex-row sm:gap-2 sm:text-sm"
              onClick={() => {
                const next = { ...values };
                if (next.backgroundColor === label) delete next.backgroundColor;
                else next.backgroundColor = label;
                onChange(next, undefined, quantity);
              }}>
              <span className="size-4 rounded-full border border-black/20" style={{ backgroundColor: color }} />
              {label}
            </button>
          ))}
        </div>
      </fieldset>}
      {session && <Choices title="Jenis foto" choices={[
        { label: "Pas Foto", hint: `${INCLUDED_PRINTS} cetakan gratis` },
        { label: "Foto Gaya", hint: "Maks. 5 orang · Gratis 1 cetak 4R", price: SESSION_PRICES["Foto Gaya"] },
        { label: "Foto Group", hint: "Gratis 1 cetak 4R", price: SESSION_PRICES["Foto Group"] },
      ]} value={service} select={selectService} />}
      {printing && <Choices title="Jenis cetak" choices={[{ label: "Pas Foto" }, { label: "Ukuran R" }, { label: "Canvas" }]}
        value={service} select={selectService} />}
      {(pas || smallPrint) && <Choices title={pas ? "Harga sesi" : "Harga per lembar"} choices={priced(pas ? PAS_PRICES : PRINT_PRICES)}
        value={speed} select={(next) => onChange({ ...values, speed: next }, photoPrints, quantity)} />}
      {(pas || printing) && service && !choices.length && <p role="alert" className="form-error">
        Belum ada ukuran aktif untuk layanan ini. Hubungi Admin.
      </p>}
      {service && !pas && !printing && <div className={`grid gap-3 sm:grid-cols-2 ${service === "Foto Gaya" && rate4R != null ? "lg:grid-cols-3" : ""}`}>
        {service === "Foto Gaya" && <label className="grid gap-1.5 font-semibold">Jumlah orang
          <input className="field-control" type="number" inputMode="numeric" min="1" max="5" required value={String(values.people)}
            onChange={(event) => onChange({ ...values, people: event.target.value }, photoPrints, quantity)} />
        </label>}
        <label className="grid gap-1.5 font-semibold">{session ? "Jumlah sesi" : "Jumlah"}
          <input className="field-control" type="number" inputMode="numeric" min="1" step="1" required value={quantity}
            onChange={(event) => onChange(values, photoPrints, event.target.value)} />
        </label>
        {includes4R && rate4R != null && <label className="grid gap-1.5 font-semibold">Jumlah cetak 4R per sesi
          <input className="field-control" type="number" inputMode="numeric" min="1" step="1" required value={String(values.copies4R ?? "1")}
            onChange={(event) => onChange({ ...values, copies4R: event.target.value }, photoPrints, quantity)} />
        </label>}
      </div>}
      {includes4R && <p className="text-muted">Termasuk 1 lembar 4R gratis per sesi.{rate4R != null && ` Tambahan 4R ${formatRupiah(rate4R)}/lembar.`}</p>}
      {(pas || (printing && service) || (includes4R && choices.length > 0)) && <div className="grid gap-2">
        {includes4R && rows.length > 0 && <p className="font-semibold">Cetakan tambahan per sesi</p>}
        {rows.map((row, index) => (
          <div key={index} className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1">
              <SizeSelect choices={choices.filter(({ label }) => label === row.size || !rows.some((item) => item.size === label))}
                value={row.size} select={(size) => changeRow(index, { size })} />
            </div>
            <label className="grid w-24 gap-1.5 font-semibold sm:w-1/3">Jumlah cetak
              <input className="field-control" type="number" inputMode="numeric" min="1" step="1" required value={row.count}
                onChange={(event) => changeRow(index, { count: event.target.value })} />
            </label>
            {(includes4R || rows.length > 1) && <button type="button" className="action-secondary min-w-11 px-2 sm:px-3"
              aria-label={`Hapus ukuran ${row.size || index + 1}`} onClick={() => changeRows(rows.filter((_, i) => i !== index))}>
              <span className="text-xl sm:hidden" aria-hidden="true">×</span><span className="hidden sm:inline">Hapus</span>
            </button>}
            {(includes4R || rows.length > 1) && <PrintSubtotal price={choices.find(({ label }) => label === row.size)?.price} count={row.count} />}
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {pas && <p className="text-muted">Termasuk {INCLUDED_PRINTS} cetakan gratis per sesi.{rate && ` Tambahan ${formatRupiah(rate)}/lembar.`}</p>}
          {rows.length < choices.length && <button type="button" className="action-secondary"
            onClick={() => changeRows([...rows, { size: "", count: "1" }])}>Tambah ukuran</button>}
        </div>
      </div>}
      {quote && total !== null && Number.isSafeInteger(total) && Number(quantity) > 0 &&
        <div aria-live="polite" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2 tabular-nums">
          <span>{breakdown ? `${breakdown.copies} lembar · ${formatRupiah(breakdown.base)}${breakdown.extra ? ` + ${breakdown.extra} × ${formatRupiah(breakdown.rate)}` : ""}`
            : quote.printCopies && !smallPrint ? `${quote.printCopies} lembar · ${rows.length} ukuran`
            : `${quantity} × ${formatRupiah(quote.unitPrice)}`}</span>
          <strong className="text-base">{formatRupiah(total)}</strong>
        </div>}
    </div>
  );
}
