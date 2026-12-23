"use client";

import { choiceOptions, fieldVisible, PRINT_POSITIONS, STAMP_COLORS, STAMP_COLOR_KEYS, type CatalogField, type CatalogValues, type PrintSize } from "@/lib/catalog";
import { SearchPicker } from "./search-picker";
import { printLayout } from "@/lib/print-pricing";

export function CatalogFields({ fields, values, onChange, required = true }: {
  fields: readonly CatalogField[]; values: CatalogValues; onChange: (values: CatalogValues) => void; required?: boolean;
}) {
  function update(field: CatalogField, value: string | boolean) {
    const next = { ...values, [field.key]: value };
    for (const dependent of fields) {
      if (!fieldVisible(dependent, next)) {
        delete next[dependent.key];
      } else if (dependent.kind === "choice" && !choiceOptions(dependent, next).some((option) => option === next[dependent.key])) {
        delete next[dependent.key];
      }
    }
    onChange(next);
  }

  return fields.map((field) => {
    if (!fieldVisible(field, values)) return null;
    const value = values[field.key];
    if (field.kind === "stampColors") {
      const count = 1 + STAMP_COLOR_KEYS.slice(1).filter((key) => key in values).length;
      return (
        <div key={field.key} className="col-span-full grid items-end gap-3 sm:grid-cols-2">
          {STAMP_COLOR_KEYS.slice(0, count).map((key, index) => (
            <SearchPicker key={key} label={`Warna ${index + 1}`} value={String(values[key] ?? "")}
              required={required} options={STAMP_COLORS.map((color) => ({ label: color, value: color }))}
              onChange={(color) => onChange({ ...values, [key]: color })} />
          ))}
          <div className="flex flex-wrap gap-2">
            {count < STAMP_COLOR_KEYS.length && <button type="button" className="action-secondary"
              onClick={() => onChange({ ...values, [STAMP_COLOR_KEYS[count]]: "" })}>+ Tambah warna</button>}
            {count > 1 && <button type="button" className="action-secondary" onClick={() => {
              const next = { ...values };
              delete next[STAMP_COLOR_KEYS[count - 1]];
              onChange(next);
            }}>Hapus warna {count}</button>}
          </div>
        </div>
      );
    }
    if (field.kind === "choice") {
      const options = choiceOptions(field, values);
      if (!options.length) return null;
      return <SearchPicker key={field.key} label={field.label} required={required && !field.optional} value={typeof value === "string" ? value : options.length === 1 ? options[0] : ""}
        options={[...(field.optional ? [{ value: "", label: "Tanpa rincian" }] : []),
          ...options.map((option) => ({ value: option, label: option }))]} onChange={(selected) => update(field, selected)} />;
    }
    if (field.kind === "check") {
      return (
        <label key={field.key} className="flex min-h-11 items-center gap-2 self-end rounded-lg border border-line px-3 text-sm font-semibold">
          <input type="checkbox" checked={value === true} onChange={(event) => update(field, event.target.checked)} />
          {field.label}
        </label>
      );
    }
    return (
      <label key={field.key} className="grid gap-1.5 text-sm font-semibold">
        {field.label}
        <input className="field-control" type={field.kind === "integer" ? "number" : "text"} min={1} step={1} max={field.max} required={required && field.required}
          maxLength={160} value={typeof value === "string" ? value : ""} onChange={(event) => update(field, event.target.value)} />
      </label>
    );
  });
}

export function PrintLayoutHint({ catalogKey, width, height, unit, quantity }: {
  catalogKey: string | null; width: string; height: string; unit: string; quantity: string;
}) {
  if (!catalogKey || !["baliho", "one-way", "albatros", "backlite", "umbul-umbul", "dtf"].includes(catalogKey)) return null;
  const layout = printLayout(catalogKey, { width: Number(width), height: Number(height), unit });
  let hint = "Gunakan satuan mm, cm, atau m. Lebar bahan dipilih otomatis.";
  if (catalogKey === "dtf") hint = "Panjang minimal 50 cm. Gunakan satuan mm, cm, atau m.";
  else if (layout) {
    hint = catalogKey === "umbul-umbul"
      ? `Bahan L150 muat ${layout.across} buah per bentang. ${Number(quantity) > 0 ? `Ditagih ${Math.ceil(Number(quantity) / layout.across)} bentang.` : ""}`
      : `Bahan L${layout.roll} · Panjang untuk perhitungan harga ${layout.length} cm.`;
  } else if (Number(width) > 0 && Number(height) > 0) {
    hint = "Periksa lebar dan satuan (mm, cm, m). Jika melebihi lebar bahan, Kasir mengisi harga secara manual.";
  }
  return <p className="mt-2 text-sm text-muted" aria-live="polite">{hint}</p>;
}

export function SizeFields({ width, height, unit, update, required }: {
  width: string; height: string; unit: string; update: (fields: Partial<Pick<PrintSize, "width" | "height" | "unit">>) => void; required?: boolean;
}) {
  return (
    <>
      <label className="grid gap-1.5 text-sm font-semibold">
        Lebar
        <input className="field-control" type="number" inputMode="decimal" step="any" min="0" required={required}
          value={width} onChange={(event) => update({ width: event.target.value })} />
      </label>
      <label className="grid gap-1.5 text-sm font-semibold">
        Panjang
        <input className="field-control" type="number" inputMode="decimal" step="any" min="0" required={required}
          value={height} onChange={(event) => update({ height: event.target.value })} />
      </label>
      <label className="grid gap-1.5 text-sm font-semibold">
        Satuan
        <input className="field-control" required={required} maxLength={12} value={unit} onChange={(event) => update({ unit: event.target.value })} />
      </label>
    </>
  );
}

export function blankPrintSizes(): PrintSize[] {
  return PRINT_POSITIONS.map((position) => ({ position, width: "", height: "", unit: "cm" }));
}

export function SablonSizes({ sizes, onChange }: { sizes: PrintSize[]; onChange: (sizes: PrintSize[]) => void }) {
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      {PRINT_POSITIONS.map((position) => {
        const counts = sizes.filter((size) => size.position === position).length;
        return (
          <fieldset key={position} className="min-w-0 rounded-lg border border-line p-3" aria-label={`Ukuran sablon ${position}`}>
            <legend className="px-1 text-sm font-bold">{position}</legend>
            {sizes.map((size, index) => size.position === position && (
              <div key={index} className="mb-3 grid grid-cols-3 gap-2">
                <SizeFields {...size} required={Boolean(size.width || size.height)} update={(fields) =>
                  onChange(sizes.map((row, rowIndex) => rowIndex === index ? { ...row, ...fields } : row))} />
                {counts > 1 && (
                  <button type="button" className="col-span-3 justify-self-start text-sm font-semibold text-accent hover:underline"
                    onClick={() => onChange(sizes.filter((_, rowIndex) => rowIndex !== index))}>Hapus ukuran</button>
                )}
              </div>
            ))}
            {sizes.length < 100 && <button type="button" className="action-secondary"
              onClick={() => onChange([...sizes, { position, width: "", height: "", unit: "cm" }])}>Tambah ukuran</button>}
          </fieldset>
        );
      })}
    </div>
  );
}
