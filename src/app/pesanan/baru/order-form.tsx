"use client";

import { useActionState, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { saveOrder, type OrderFormState } from "@/app/pesanan/actions";
import { FileUploadProgress } from "@/components/upload-progress";
import { blankPrintSizes, CatalogFields, PrintLayoutHint, SablonSizes, SizeFields } from "@/components/catalog-fields";
import { SearchPicker } from "@/components/search-picker";
import { PhotoFields } from "@/components/photo-fields";
import { ItemPrice } from "@/components/item-price";
import { quoteItem } from "@/lib/item-price";
import { formatRupiah, lineTotal } from "@/lib/order-values";
import { invoiceQuantity, quotePhoto, type PhotoSize } from "@/lib/photo";
import { productConfig, minimumQuantity, skipsDesign, isSideSashModel, PHOTO_KEY, SASH_KEY, SASH_SLOTS, type CatalogValues, type PhotoPrint, type PrintSize, type SashSlot } from "@/lib/catalog";
import { selectUploadFiles, uploadJobs, validateUploadFiles, type SelectedFile, type UploadProgress } from "@/lib/job-upload";
import type { ProductType } from "@/lib/orders";
import { SashFields, type SashImages } from "./sash-fields";

function blankItem(key: number) {
  return { key, productTypeId: "", optionId: "", width: "", height: "", unit: "cm", quantity: "1", notes: "",
    photos: [] as SelectedFile[], sashImages: {} as SashImages, specifications: {
      values: {} as CatalogValues, sash: {} as Partial<Record<SashSlot, string>>, sizes: [] as PrintSize[],
      photoPrints: undefined as PhotoPrint[] | undefined,
    },
  };
}

type Item = ReturnType<typeof blankItem>;

function photoOrderTotal(items: Item[], sizes: PhotoSize[]) {
  let total = 0;
  for (const { specifications, quantity } of items) {
    const quote = quotePhoto(sizes, specifications.values, specifications.photoPrints);
    if (!quote || !/^\d+$/.test(quantity) || Number(quantity) < 1) return null;
    total += lineTotal(quote.unitPrice, invoiceQuantity({ specifications, quantity: Number(quantity) }));
  }
  return Number.isSafeInteger(total) ? total : null;
}

function itemQuote(item: Item, products: ProductType[]) {
  const product = products.find((entry) => String(entry.id) === item.productTypeId);
  return product ? quoteItem(product, { ...item, values: item.specifications.values }) : null;
}

export function OrderForm({ products, requestKey }: { products: ProductType[]; requestKey: string }) {
  const router = useRouter();
  const [customerName, setCustomerName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const defaultProductId = products.length === 1 ? String(products[0].id) : "";
  const photoOrder = products.length === 1 && products[0].catalogKey === PHOTO_KEY;
  const [items, setItems] = useState(() => [{ ...blankItem(1), productTypeId: defaultProductId }]);
  const photoTotal = photoOrder ? photoOrderTotal(items, products[0].photoSizes ?? []) : null;
  const quotes = photoOrder ? [] : items.map((item) => itemQuote(item, products));
  const orderTotal = quotes.length > 1 && quotes.every((quote) => quote !== null)
    ? quotes.reduce((sum, quote) => sum + quote.total, 0) : null;
  const [savedId, setSavedId] = useState<number | null>(null);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const saved = useRef<{ id: number; jobIds: string[] } | null>(null);
  const nextKey = useRef(2);
  const [state, action, pending] = useActionState(submitOrder, { error: null });
  const productChoices = useMemo(() => products.map((product) => ({
    value: String(product.id), label: product.name, group: product.category,
  })).sort((left, right) => left.group.localeCompare(right.group, "id") || left.label.localeCompare(right.label, "id")), [products]);

  async function submitOrder(previous: OrderFormState, form: FormData): Promise<OrderFormState> {
    const itemUploads = items.map(({ photos, sashImages }) => [
      ...photos.map((selected) => ({ selected })),
      ...SASH_SLOTS.flatMap((slot) => {
        const selected = sashImages[slot];
        return selected ? [{ selected, slot }] : [];
      }),
    ]);
    const selections = itemUploads.flat().map((file) => file.selected);
    if (!selections.length) return saveOrder(previous, form);

    try {
      validateUploadFiles(selections);
    } catch (error) {
      return { error: (error as Error).message };
    }
    if (!saved.current) {
      form.set("withUploads", "yes");
      const result = await saveOrder(previous, form);
      if (!result.orderId) return result;
      saved.current = { id: result.orderId, jobIds: result.jobIds ?? [] };
      setSavedId(result.orderId);
    }

    const { id, jobIds } = saved.current;
    try {
      const tasks = itemUploads.flatMap((files, index) => files.map((file) => {
        const jobId = jobIds[index];
        if (!jobId) throw new Error("SK untuk unggahan tidak ditemukan.");
        return { jobId, ...file };
      }));
      await uploadJobs(tasks, setProgress);
    } catch (error) {
      return { error: `Pesanan sudah tersimpan. ${(error as Error).message}` };
    } finally {
      setProgress(null);
    }
    router.replace(`/pesanan/${id}`);
    return { error: null };
  }

  function addItem() {
    const key = nextKey.current++;
    setItems((previous) => [...previous, { ...blankItem(key), productTypeId: defaultProductId }]);
  }

  function updateItem(key: number, fields: Partial<Omit<Item, "key">>) {
    setItems((previous) => previous.map((item) => item.key === key ? { ...item, ...fields } : item));
  }

  return (
    <form action={action} className="mt-6 grid gap-5">
      <input type="hidden" name="requestKey" value={requestKey} />
      <input type="hidden" name="items" value={JSON.stringify(items.map(({ photos, sashImages, ...item }) => item))} />
      <fieldset disabled={pending || savedId !== null} className="panel grid min-w-0 gap-4 px-4 py-5 sm:grid-cols-2 sm:px-6">
        <label className="grid gap-1.5 text-sm font-semibold">
          Nama pelanggan
          <input className="field-control" name="customerName" autoComplete="off" value={customerName}
            onChange={(event) => setCustomerName(event.target.value)} required maxLength={120} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">
          No. HP (opsional)
          <input className="field-control" name="phoneNumber" type="tel" autoComplete="off" value={phoneNumber}
            onChange={(event) => setPhoneNumber(event.target.value)} maxLength={32} />
        </label>
      </fieldset>
      <fieldset disabled={pending || savedId !== null} className="panel min-w-0 divide-y divide-line">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <h2 className="text-lg font-bold">Item surat kerja</h2>
          {photoOrder && <p className="text-sm text-muted">Anda mencetak pesanan ini di ruang foto.</p>}
          {!photoOrder && <button type="button" className="action-secondary" onClick={addItem}>Tambah item</button>}
        </div>
        {items.map((item, index) => {
          const product = products.find((product) => String(product.id) === item.productTypeId);
          const options = product?.options ?? [];
          const config = productConfig(product);
          const photo = product?.catalogKey === PHOTO_KEY;
          const minimum = minimumQuantity(product?.catalogKey ?? null, item.specifications.values);
          const direct = product?.requiresDesign === 0 || skipsDesign(item.specifications.values);
          return (
            <fieldset key={item.key} aria-label={`Item ${index + 1}`} className="min-w-0 px-4 py-4 sm:px-6">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold">Item {index + 1}</h3>
                {items.length > 1 && (
                  <button type="button" className="rounded px-2 py-1 text-sm font-semibold text-accent hover:underline"
                    onClick={() => setItems((previous) => previous.filter((entry) => entry.key !== item.key))}>Hapus item</button>
                )}
              </div>
              {photo ? (
                <PhotoFields sizes={product.photoSizes ?? []} values={item.specifications.values} photoPrints={item.specifications.photoPrints} quantity={item.quantity}
                  onChange={(values, photoPrints, quantity) => updateItem(item.key, {
                    specifications: { ...item.specifications, values, photoPrints }, quantity,
                  })} />
              ) : <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <SearchPicker label="Jenis" options={productChoices} value={item.productTypeId} required onChange={(productTypeId) => {
                    if (productTypeId === item.productTypeId) return;
                    const next = products.find((option) => String(option.id) === productTypeId);
                    const sizes = productConfig(next)?.dimensions === "positions" ? blankPrintSizes() : [];
                    updateItem(item.key, { productTypeId, optionId: "", photos: [], sashImages: {}, width: "", height: "", unit: "cm",
                      specifications: { values: {}, sash: {}, sizes, photoPrints: undefined } });
                  }} />
                  {options.length > 0 && (
                    <SearchPicker label="Subjenis" value={item.optionId} options={[
                      { label: "Tanpa subjenis", value: "" }, ...options.map(({ id, name }) => ({ label: name, value: String(id) })),
                    ]} onChange={(optionId) => updateItem(item.key, { optionId })} />
                  )}
                  <CatalogFields fields={config?.fields ?? []} values={item.specifications.values} onChange={(values) =>
                    updateItem(item.key, { specifications: { ...item.specifications, values },
                      photos: product?.requiresDesign === 0 || skipsDesign(values) ? item.photos : [],
                    })} />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {product && (!config || config.dimensions === "standard") &&
                    <SizeFields {...item} required update={(fields) => updateItem(item.key, fields)} />}
                  <label className="grid gap-1.5 text-sm font-semibold">
                    Jumlah {minimum > 1 && `(min. ${minimum} buku)`}
                    <input className="field-control" type="number" inputMode="numeric" min={minimum} step="1" required value={item.quantity}
                      onChange={(event) => updateItem(item.key, { quantity: event.target.value })} />
                  </label>
                </div>
                {product && <PrintLayoutHint catalogKey={product.catalogKey} width={item.width} height={item.height} unit={item.unit} quantity={item.quantity} />}
                {config?.dimensions === "positions" && <SablonSizes sizes={item.specifications.sizes.length ? item.specifications.sizes : blankPrintSizes()}
                  onChange={(sizes) => updateItem(item.key, { specifications: { ...item.specifications, sizes } })} />}
                {product && <ItemPrice product={product} input={{ ...item, values: item.specifications.values }} />}
              </>}
              <label className="mt-3 grid gap-1.5 text-sm font-semibold">
                Catatan
                <textarea className="field-control" rows={2} maxLength={1000} value={item.notes}
                  onChange={(event) => updateItem(item.key, { notes: event.target.value })} />
              </label>
              {item.specifications.values["status-desain"] === "Desain Jadi" && (
                <p className="mt-3 text-sm text-muted">SK masuk antrean cetak setelah kasir membuat nota.</p>
              )}
              {direct && (
                <PhotoPicker key={product?.id} id={`photos-${item.key}`} photo={photo} hasSelection={item.photos.length > 0}
                  onChange={(photos) => updateItem(item.key, { photos })} />
              )}
              {product?.catalogKey === SASH_KEY && (
                <SashFields text={item.specifications.sash} images={item.sashImages} showPreview={!isSideSashModel(item.specifications.values.model)}
                  onText={(slot, value) => updateItem(item.key, { specifications: { ...item.specifications, sash: { ...item.specifications.sash, [slot]: value } } })}
                  onImage={(slot, file) => updateItem(item.key, { sashImages: { ...item.sashImages, [slot]: file } })} />
              )}
            </fieldset>
          );
        })}
        {orderTotal !== null && <p className="px-4 py-4 text-right text-lg font-bold tabular-nums sm:px-6" aria-live="polite">
          Total {formatRupiah(orderTotal)}
        </p>}
        {photoOrder && <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <button type="button" className="action-secondary" onClick={addItem}>Tambah item</button>
          {photoTotal !== null &&
            <strong className="text-lg tabular-nums" aria-live="polite">Total {formatRupiah(photoTotal)}</strong>}
        </div>}
      </fieldset>
      {state.error && <p role="alert" className="form-error">{state.error}</p>}
      {progress && <FileUploadProgress value={progress} />}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="action-primary" disabled={pending}>
          {pending ? "Menyimpan…" : savedId !== null ? "Coba unggah lagi" : "Buat surat kerja"}
        </button>
        {savedId !== null && !pending && <Link href={`/pesanan/${savedId}`} className="action-secondary">Lewati sisa unggahan</Link>}
      </div>
    </form>
  );
}

function PhotoPicker({ id, photo, hasSelection, onChange }: {
  id: string; photo: boolean; hasSelection: boolean; onChange: (files: SelectedFile[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="mt-4 grid gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">{photo ? "File foto (opsional)" : "File cetak (opsional)"}</label>
      <input id={id} ref={input} type="file" multiple className="file-control" aria-describedby={`${id}-limit`}
        onChange={(event) => onChange(selectUploadFiles(event.target.files))} />
      <p id={`${id}-limit`} className="text-sm text-muted">Maksimal 500 MB per file.</p>
      {hasSelection && (
        <button type="button" className="action-secondary justify-self-start" onClick={() => {
          if (input.current) input.current.value = "";
          onChange([]);
        }}>Hapus pilihan file</button>
      )}
    </div>
  );
}
