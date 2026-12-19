"use client";

import { useId } from "react";
import type { CatalogValues, PhotoPrint } from "@/lib/catalog";
import { formatRupiah } from "@/lib/order-values";
import { EDIT_PRICES, INCLUDED_PRINTS, PAS_PRICES, PRINT_PRICES, print4RPrice, quotePhoto, SESSION_PRICES, type PhotoSize } from "@/lib/photo";

type Choice = { label: string; price?: number; hint?: string };

function priced(prices: Record<string, number>): Choice[] {
  return Object.entries(prices).map(([label, price]) => ({ label, price }));
}

function Choices({ title, choices, value, select }: {
  title: string; choices: Choice[]; value: string | boolean; select: (value: string) => void;
}) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 font-semibold">{title}</legend>
      <div className={`grid gap-2 ${choices.length === 2 ? "grid-cols-2" : choices.length === 3 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-3"}`}>
        {choices.map(({ label, price, hint }) => (
          <label key={label} className={`relative flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-lg border px-1 py-2 text-center wrap-anywhere has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${value === label
            ? "border-accent bg-accent text-white" : "border-line hover:border-accent"}`}>
            <input type="radio" className="sr-only" name={name} required checked={value === label}
              value={label} onChange={() => select(label)} />
            <span className="font-semibold">{label}</span>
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
          <option key={label} value={label}>{label}{price != null && ` · ${formatRupiah(price)}`}</option>
        ))}
      </select>
    </label>
  );
}

export function PhotoFields({ sizes, values, photoPrints = [], quantity, onChange }: {
  sizes: PhotoSize[]; values: CatalogValues; photoPrints?: PhotoPrint[]; quantity: string;
  onChange: (values: CatalogValues, prints: PhotoPrint[] | undefined, quantity: string) => void;
}) {
  const { category, service, size, speed } = values;
  const session = category === "Foto";
  const printing = category === "Cetak Foto";
  const pas = session && service === "Pas Foto";
  const includes4R = session && (service === "Foto Gaya" || service === "Foto Group");
  const rate4R = print4RPrice(sizes);
  const smallPrint = printing && service === "Pas Foto";
  const quote = quotePhoto(sizes, values, photoPrints);
  const total = quote && /^\d+$/.test(quantity) ? quote.unitPrice * Number(quantity) : null;
  const breakdown = quote?.session;
  const rate = speed === "Express" || speed === "Reguler" ? PRINT_PRICES[speed] : null;
  const choices = sizes.filter((entry) => entry.service === service)
    .map(({ name, unitPrice }) => ({ label: name, price: unitPrice ?? undefined }));
  function selectService(next: string) {
    const prints = session && next === "Pas Foto" ? [{ size: "", count: String(INCLUDED_PRINTS) }] : undefined;
    onChange({ category, service: next, ...(next === "Foto Gaya" ? { people: "1" } : {}) }, prints, "1");
  }
  function changeRow(index: number, update: Partial<PhotoPrint>) {
    onChange(values, photoPrints.map((row, i) => i === index ? { ...row, ...update } : row), "1");
  }

  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <Choices title="Kategori" choices={[{ label: "Edit" }, { label: "Foto" }, { label: "Cetak Foto" }]}
        value={category} select={(next) => onChange({ category: next }, undefined, "1")} />
      {category === "Edit" && <Choices title="Jenis edit" choices={priced(EDIT_PRICES)} value={service} select={selectService} />}
      {session && <Choices title="Jenis foto" choices={[
        { label: "Pas Foto", hint: `${INCLUDED_PRINTS} cetakan gratis` },
        { label: "Foto Gaya", hint: "Maks. 5 orang · Gratis 1 cetak 4R", price: SESSION_PRICES["Foto Gaya"] },
        { label: "Foto Group", hint: "Gratis 1 cetak 4R", price: SESSION_PRICES["Foto Group"] },
      ]} value={service} select={selectService} />}
      {printing && <Choices title="Jenis cetak" choices={[{ label: "Pas Foto" }, { label: "Ukuran R" }, { label: "Canvas" }]}
        value={service} select={selectService} />}
      {(pas || smallPrint) && <Choices title={pas ? "Harga sesi" : "Harga per lembar"} choices={priced(pas ? PAS_PRICES : PRINT_PRICES)}
        value={speed} select={(next) => onChange({ ...values, speed: next }, pas ? photoPrints : undefined, quantity)} />}
      {(pas || printing) && service && !choices.length && <p role="alert" className="form-error">
        Belum ada ukuran aktif untuk layanan ini. Hubungi Admin.
      </p>}
      {pas && <div className="grid gap-2">
        {photoPrints.map((row, index) => (
          <div key={index} className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <SizeSelect choices={choices.filter(({ label }) => label === row.size || !photoPrints.some((item) => item.size === label))}
                value={row.size} select={(size) => changeRow(index, { size })} />
            </div>
            <label className="grid w-24 gap-1.5 font-semibold sm:w-28">Jumlah cetak
              <input className="field-control" type="number" inputMode="numeric" min="1" step="1" required value={row.count}
                onChange={(event) => changeRow(index, { count: event.target.value })} />
            </label>
            {photoPrints.length > 1 && <button type="button" className="action-secondary min-w-11 px-2 sm:px-3"
              aria-label={`Hapus ukuran ${row.size || index + 1}`} onClick={() => onChange(values, photoPrints.filter((_, i) => i !== index), "1")}>
              <span className="text-xl sm:hidden" aria-hidden="true">×</span><span className="hidden sm:inline">Hapus</span>
            </button>}
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted">Termasuk {INCLUDED_PRINTS} cetakan gratis per sesi.{rate && ` Tambahan ${formatRupiah(rate)}/lembar.`}</p>
          {photoPrints.length < choices.length && <button type="button" className="action-secondary"
            onClick={() => onChange(values, [...photoPrints, { size: "", count: "1" }], "1")}>Tambah ukuran</button>}
        </div>
      </div>}
      {service && !pas && <div className={`grid gap-3 sm:grid-cols-2 ${service === "Foto Gaya" && rate4R != null ? "lg:grid-cols-3" : ""}`}>
        {printing && <SizeSelect choices={choices}
          value={size} select={(next) => onChange({ ...values, size: next }, undefined, quantity)} />}
        {service === "Foto Gaya" && <label className="grid gap-1.5 font-semibold">Jumlah orang
          <input className="field-control" type="number" inputMode="numeric" min="1" max="5" required value={String(values.people)}
            onChange={(event) => onChange({ ...values, people: event.target.value }, undefined, quantity)} />
        </label>}
        <label className="grid gap-1.5 font-semibold">{printing ? "Jumlah cetak" : session ? "Jumlah sesi" : "Jumlah"}
          <input className="field-control" type="number" inputMode="numeric" min="1" step="1" required value={quantity}
            onChange={(event) => onChange(values, undefined, event.target.value)} />
        </label>
        {includes4R && rate4R != null && <label className="grid gap-1.5 font-semibold">Jumlah cetak 4R per sesi
          <input className="field-control" type="number" inputMode="numeric" min="1" step="1" required value={String(values.copies4R ?? "1")}
            onChange={(event) => onChange({ ...values, copies4R: event.target.value }, undefined, quantity)} />
        </label>}
      </div>}
      {includes4R && <p className="text-muted">Termasuk 1 lembar 4R gratis per sesi.{rate4R != null && ` Tambahan ${formatRupiah(rate4R)}/lembar.`}</p>}
      {quote && total !== null && Number.isSafeInteger(total) && Number(quantity) > 0 &&
        <div aria-live="polite" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2 tabular-nums">
          <span>{breakdown ? `${breakdown.copies} lembar · ${formatRupiah(breakdown.base)}${breakdown.extra ? ` + ${breakdown.extra} × ${formatRupiah(breakdown.rate)}` : ""}`
            : `${quantity} × ${formatRupiah(quote.unitPrice)}`}</span>
          <strong className="text-base">{formatRupiah(total)}</strong>
        </div>}
    </div>
  );
}
