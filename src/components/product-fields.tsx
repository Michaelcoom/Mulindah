"use client";

import { useState } from "react";
import { blankPrintSizes, CatalogFields, PrintLayoutHint, SablonSizes, SizeFields } from "@/components/catalog-fields";
import { printLayout } from "@/lib/print-pricing";
import { ItemPrice } from "@/components/item-price";
import { quoteItem } from "@/lib/item-price";
import { SearchPicker } from "@/components/search-picker";
import { productConfig, minimumQuantity, PHOTO_KEY, SASH_HINTS, SASH_SLOTS, SASH_KEY, type JobSpecifications } from "@/lib/catalog";
import { PhotoFields } from "@/components/photo-fields";
import { RupiahInput } from "@/components/rupiah-input";
import { hasCombinedPrice, quotePhoto, selectableSizes } from "@/lib/photo";
import type { Job, ProductType } from "@/lib/orders";

export function ProductFields({ job, products, billing }: { job: Job; products: ProductType[]; billing?: { price?: number } }) {
  const [productId, setProductId] = useState(job.productTypeId);
  const [optionId, setOptionId] = useState(job.optionId);
  const [size, setSize] = useState({ width: String(job.width), height: String(job.height), unit: job.unit });
  const [specifications, setSpecifications] = useState(job.specifications);
  const [changed, setChanged] = useState(false);
  const [quantity, setQuantity] = useState(String(job.quantity));
  const type = products.find((item) => item.id === productId);
  const config = productConfig(type);
  const minimum = !changed && quantity === String(job.quantity) ? 1 : minimumQuantity(type?.catalogKey ?? null, specifications.values ?? {});
  const hasDimensions = productId === job.productTypeId ? job.hasDimensions === 1 : !config || config.dimensions === "standard";
  const photo = type?.catalogKey === PHOTO_KEY && !hasDimensions;
  const photoSizes = selectableSizes(type?.photoSizes ?? [], productId === job.productTypeId ? job.specifications : undefined);
  const quote = photo && changed ? quotePhoto(photoSizes, specifications.values ?? {}, specifications.photoPrints) : null;
  const originalRate = quote && job.catalogKey === PHOTO_KEY ? quotePhoto(photoSizes, job.specifications.values ?? {}, job.specifications.photoPrints)?.unitPrice : null;
  const combined = hasCombinedPrice(specifications);
  const perWidth = type?.catalogKey === "umbul-umbul" &&
    printLayout(type.catalogKey, { width: Number(size.width), height: Number(size.height), unit: size.unit })?.across;
  const price = quote && (originalRate !== quote.unitPrice || combined !== hasCombinedPrice(job.specifications)) ? quote.unitPrice : billing?.price;
  const options = type?.options.filter((option) => option.active || option.id === job.optionId) ?? [];
  const productOptions = products.filter((item) => item.active || item.id === job.productTypeId).map((item) => ({
    value: String(item.id), label: item.name + (item.active ? "" : " (nonaktif)"),
    group: item.category,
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
        {(!photo || products.length > 1) && <SearchPicker label="Jenis" required value={String(productId)} options={productOptions} onChange={(value) => {
          const selected = Number(value);
          if (selected === productId) return;
          setProductId(selected);
          if (photo || products.find((item) => item.id === selected)?.catalogKey === PHOTO_KEY) {
            setQuantity(selected === job.productTypeId ? String(job.quantity) : "1");
          }
          setOptionId(selected === job.productTypeId ? job.optionId : null);
          setSize(selected === job.productTypeId ? { width: String(job.width), height: String(job.height), unit: job.unit }
            : { width: "", height: "", unit: "cm" });
          setSpecifications(selected === job.productTypeId ? job.specifications : {});
          setChanged(selected !== job.productTypeId);
        }} />}
        {!photo && options.length > 0 && (
          <SearchPicker label="Subjenis" value={String(optionId ?? "")} options={[
            { value: "", label: "Tanpa subjenis" },
            ...options.map((option) => ({ value: String(option.id), label: option.name + (option.active ? "" : " (nonaktif)") })),
          ]} onChange={(value) => setOptionId(value ? Number(value) : null)} />
        )}
        <CatalogFields fields={config?.fields ?? []} values={specifications.values ?? {}}
          required={changed}
          onChange={(values) => updateSpecifications({ ...specifications, values })} />
      </div>
      {photo && <>
        <input type="hidden" name={`${job.id}:quantity`} value={quantity} />
        <PhotoFields sizes={photoSizes} values={specifications.values ?? {}} photoPrints={specifications.photoPrints} quantity={quantity}
          onChange={(values, photoPrints, count) => {
            setQuantity(count);
            updateSpecifications({ values, photoPrints });
          }} />
      </>}
      {hasDimensions && (
        <div className="mt-3 grid grid-cols-3 gap-3">
          <SizeFields {...size} required update={(fields) => setSize({ ...size, ...fields })} />
        </div>
      )}
      {hasDimensions && type && <PrintLayoutHint catalogKey={type.catalogKey} {...size} quantity={quantity} />}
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
      <div className="mt-3 flex flex-wrap items-start gap-3">
        {!photo && <label className="grid w-40 gap-1.5 text-sm font-semibold">Jumlah {minimum > 1 && `(min. ${minimum} buku)`}
          <input className="field-control" type="number" name={`${job.id}:quantity`} required min={minimum} step={1} value={quantity}
            onChange={(event) => setQuantity(event.target.value)} />
        </label>}
        <label className="grid min-w-48 flex-1 gap-1.5 text-sm font-semibold">Catatan
          <textarea className="field-control" name={`${job.id}:notes`} rows={2} maxLength={1000} defaultValue={job.notes} />
        </label>
        {billing && <label className="grid gap-1.5 text-sm font-semibold">{combined ? "Harga semua ukuran (Rp)"
          : perWidth ? "Harga per bentang (Rp)" : "Harga satuan (Rp)"}
          <RupiahInput key={price} name={`${job.id}:price`} required defaultValue={price} />
        </label>}
      </div>
      {!photo && type?.prices && <ItemPrice quote={quoteItem(type, {
        ...size, optionId: String(optionId ?? ""), quantity, values: specifications.values ?? {},
      })} />}
    </>
  );
}
