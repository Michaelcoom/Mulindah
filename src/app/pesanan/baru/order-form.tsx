"use client";

import { useActionState, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { saveOrder, type OrderFormState } from "@/app/pesanan/actions";
import { FileUploadProgress } from "@/components/upload-progress";
import { selectUploadFiles, uploadJobs, validateUploadFiles, type SelectedFile, type UploadProgress } from "@/lib/job-upload";
import type { ProductType } from "@/lib/orders";

function blankItem(key: number) {
  return { key, productTypeId: "", optionId: "", width: "", height: "", unit: "cm", quantity: "1", photos: [] as SelectedFile[] };
}

type Item = ReturnType<typeof blankItem>;

export function OrderForm({ products, requestKey }: { products: ProductType[]; requestKey: string }) {
  const router = useRouter();
  const [customerName, setCustomerName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [items, setItems] = useState(() => [blankItem(1)]);
  const [savedId, setSavedId] = useState<number | null>(null);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const saved = useRef<{ id: number; photoJobs: (string | null)[] } | null>(null);
  const nextKey = useRef(2);
  const [state, action, pending] = useActionState(submitOrder, { error: null });

  async function submitOrder(previous: OrderFormState, form: FormData): Promise<OrderFormState> {
    const selections = items.flatMap((item) => item.photos);
    if (!selections.length) return saveOrder(previous, form);

    try {
      validateUploadFiles(selections);
    } catch (error) {
      return { error: (error as Error).message };
    }
    if (!saved.current) {
      form.set("withPhotos", "yes");
      const result = await saveOrder(previous, form);
      if (!result.orderId) return result;
      saved.current = { id: result.orderId, photoJobs: result.photoJobs ?? [] };
      setSavedId(result.orderId);
    }

    const { id, photoJobs } = saved.current;
    try {
      const tasks = items.flatMap((item, index) => item.photos.map((selected) => {
        const jobId = photoJobs[index];
        if (!jobId) throw new Error("SK untuk file foto tidak ditemukan. Buka detail pesanan untuk melanjutkan.");
        return { jobId, selected };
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

  function updateItem(key: number, fields: Partial<Omit<Item, "key">>) {
    setItems((previous) => previous.map((item) => item.key === key ? { ...item, ...fields } : item));
  }

  return (
    <form action={action} className="mt-6 grid gap-5">
      <input type="hidden" name="requestKey" value={requestKey} />
      <input type="hidden" name="items" value={JSON.stringify(items.map(({ photos, ...item }) => item))} />
      <fieldset disabled={pending || savedId !== null} className="panel grid min-w-0 gap-4 px-4 py-5 sm:grid-cols-2 sm:px-6">
        <label className="grid gap-1.5 text-sm font-semibold">
          Nama pelanggan
          <input className="field-control" name="customerName" autoComplete="off" value={customerName}
            onChange={(event) => setCustomerName(event.target.value)} required maxLength={120} />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">
          No. HP
          <input className="field-control" name="phoneNumber" type="tel" autoComplete="off" value={phoneNumber}
            onChange={(event) => setPhoneNumber(event.target.value)} required maxLength={32} />
        </label>
      </fieldset>
      <fieldset disabled={pending || savedId !== null} className="panel min-w-0 divide-y divide-line">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <h2 className="text-lg font-bold">Item surat kerja</h2>
          <button type="button" className="action-secondary" onClick={() => {
            const key = nextKey.current++;
            setItems((previous) => [...previous, blankItem(key)]);
          }}>Tambah item</button>
        </div>
        {items.map((item, index) => {
          const product = products.find((product) => String(product.id) === item.productTypeId);
          const options = product?.options ?? [];
          return (
            <fieldset key={item.key} aria-label={`Item ${index + 1}`} className="min-w-0 px-4 py-4 sm:px-6">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold">Item {index + 1}</h3>
                {items.length > 1 && (
                  <button type="button" className="rounded px-2 py-1 text-sm font-semibold text-accent hover:underline"
                    onClick={() => setItems((previous) => previous.filter((entry) => entry.key !== item.key))}>Hapus item</button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5 text-sm font-semibold">
                  <label htmlFor={`type-${item.key}`}>Jenis</label>
                  <select id={`type-${item.key}`} className="field-control" value={item.productTypeId}
                    onChange={(event) => updateItem(item.key, { productTypeId: event.target.value, optionId: "", photos: [] })} required>
                    <option value="">Pilih jenis</option>
                    {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
                  </select>
                </div>
                {options.length > 0 && (
                  <div className="grid gap-1.5 text-sm font-semibold">
                    <label htmlFor={`option-${item.key}`}>Subjenis</label>
                    <select id={`option-${item.key}`} className="field-control" value={item.optionId}
                      onChange={(event) => updateItem(item.key, { optionId: event.target.value })}>
                      <option value="">Tanpa subjenis</option>
                      {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                    </select>
                  </div>
                )}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="grid gap-1.5 text-sm font-semibold">
                  Lebar
                  <input className="field-control" type="number" inputMode="decimal" step="any" min="0" required value={item.width}
                    onChange={(event) => updateItem(item.key, { width: event.target.value })} />
                </label>
                <label className="grid gap-1.5 text-sm font-semibold">
                  Tinggi
                  <input className="field-control" type="number" inputMode="decimal" step="any" min="0" required value={item.height}
                    onChange={(event) => updateItem(item.key, { height: event.target.value })} />
                </label>
                <label className="grid gap-1.5 text-sm font-semibold">
                  Satuan
                  <input className="field-control" required maxLength={12} value={item.unit}
                    onChange={(event) => updateItem(item.key, { unit: event.target.value })} />
                </label>
                <label className="grid gap-1.5 text-sm font-semibold">
                  Jumlah
                  <input className="field-control" type="number" inputMode="numeric" min="1" step="1" required value={item.quantity}
                    onChange={(event) => updateItem(item.key, { quantity: event.target.value })} />
                </label>
              </div>
              {product?.requiresDesign === 0 && (
                <PhotoPicker key={product.id} id={`photos-${item.key}`} hasSelection={item.photos.length > 0}
                  onChange={(photos) => updateItem(item.key, { photos })} />
              )}
            </fieldset>
          );
        })}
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

function PhotoPicker({ id, hasSelection, onChange }: {
  id: string; hasSelection: boolean; onChange: (files: SelectedFile[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="mt-4 grid gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">File foto (opsional)</label>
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
