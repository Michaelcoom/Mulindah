"use client";

import { useState } from "react";
import { blankPrintSizes, CatalogFields, SablonSizes, SizeFields } from "@/components/catalog-fields";
import { SearchPicker } from "@/components/search-picker";
import { catalogProduct, SASH_HINTS, SASH_SLOTS, SASH_KEY, type JobSpecifications } from "@/lib/catalog";
import type { Job, ProductType } from "@/lib/orders";

export function ProductFields({ job, products }: { job: Job; products: ProductType[] }) {
  const [productId, setProductId] = useState(job.productTypeId);
  const [optionId, setOptionId] = useState(job.optionId);
  const [size, setSize] = useState({ width: String(job.width), height: String(job.height), unit: job.unit });
  const [specifications, setSpecifications] = useState(job.specifications);
  const [changed, setChanged] = useState(false);
  const type = products.find((item) => item.id === productId);
  const config = catalogProduct(type?.catalogKey ?? null);
  const hasDimensions = productId === job.productTypeId ? job.hasDimensions === 1 : !config || config.dimensions === "standard";
  const options = type?.options.filter((option) => option.active || option.id === job.optionId) ?? [];
  const productOptions = products.filter((item) => item.active || item.id === job.productTypeId).map((item) => ({
    value: String(item.id), label: item.name + (item.active ? "" : " (nonaktif)"),
    group: catalogProduct(item.catalogKey)?.group ?? "Lainnya",
  })).sort((left, right) => left.group.localeCompare(right.group, "id") || left.label.localeCompare(right.label, "id"));

  function updateSpecifications(next: JobSpecifications) {
    setChanged(true);
    setSpecifications(next);
  }

  return (
    <>
      <input type="hidden" name={`${job.id}:product`} value={productId} />
      <input type="hidden" name={`${job.id}:option`} value={optionId ?? ""} />
      <input type="hidden" name={`${job.id}:width`} value={size.width} />
      <input type="hidden" name={`${job.id}:height`} value={size.height} />
      <input type="hidden" name={`${job.id}:unit`} value={size.unit} />
      {changed && <input type="hidden" name={`${job.id}:specifications`} value={JSON.stringify(specifications)} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <SearchPicker label="Jenis" required value={String(productId)} options={productOptions} onChange={(value) => {
          const selected = Number(value);
          if (selected === productId) return;
          setProductId(selected);
          setOptionId(selected === job.productTypeId ? job.optionId : null);
          setSize(selected === job.productTypeId ? { width: String(job.width), height: String(job.height), unit: job.unit }
            : { width: "", height: "", unit: "cm" });
          setSpecifications(selected === job.productTypeId ? job.specifications : {});
          setChanged(selected !== job.productTypeId);
        }} />
        {options.length > 0 && (
          <SearchPicker label="Subjenis" value={String(optionId ?? "")} options={[
            { value: "", label: "Tanpa subjenis" },
            ...options.map((option) => ({ value: String(option.id), label: option.name + (option.active ? "" : " (nonaktif)") })),
          ]} onChange={(value) => setOptionId(value ? Number(value) : null)} />
        )}
        <CatalogFields fields={config?.fields ?? []} values={specifications.values ?? {}}
          required={changed || Boolean(job.specifications.values && (type?.catalogKey !== "stempel" || specifications.values?.warna1))}
          onChange={(values) => updateSpecifications({ ...specifications, values })} />
      </div>
      {hasDimensions && (
        <div className="mt-3 grid grid-cols-3 gap-3">
          <SizeFields {...size} required update={(fields) => setSize({ ...size, ...fields })} />
        </div>
      )}
      {config?.dimensions === "positions" && (
        <SablonSizes sizes={specifications.sizes?.length ? specifications.sizes : blankPrintSizes()}
          onChange={(sizes) => updateSpecifications({ ...specifications, sizes })} />
      )}
      {type?.catalogKey === SASH_KEY && (
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {SASH_SLOTS.map((slot) => (
            <label key={slot} className="grid gap-1.5 text-sm font-semibold">
              Selempang {slot}
              <input className="field-control" maxLength={160} placeholder={SASH_HINTS[slot]} value={specifications.sash?.[slot] ?? ""}
                onChange={(event) => updateSpecifications({ ...specifications, sash: { ...specifications.sash, [slot]: event.target.value } })} />
            </label>
          ))}
        </div>
      )}
    </>
  );
}
