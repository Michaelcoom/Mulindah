"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { StockItem } from "@/lib/inventory";
import { RupiahInput } from "@/components/rupiah-input";
import { formatStock, movementNames, parseStock, stockVariants, type StockProduct } from "@/lib/stock-values";
import { saveStock } from "./actions";

export type StockEditor = { action: "create" } | { action: "edit" | "masuk" | "opname"; item: StockItem };

function ItemFields({ item, products }: { item?: StockItem; products: StockProduct[] }) {
  const [productId, setProductId] = useState("");
  const product = products.find(({ id }) => String(id) === productId);
  const variants = stockVariants(product?.catalogKey ?? null);
  const [rate, setRate] = useState(String(item?.perUnit ?? 1));
  return (
    <>
      {item ? <p className="rounded-lg bg-surface p-3 font-semibold wrap-anywhere">{item.name}</p> : (
        <>
          <label className="grid gap-1.5 text-sm font-semibold">
            Produk pada SK
            <select name="productId" className="field-control" required value={productId} onChange={(event) => setProductId(event.target.value)}>
              <option value="">Pilih jenis produk</option>
              {products.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          {variants.length > 0 && <label className="grid gap-1.5 text-sm font-semibold">
            Varian
            <select key={productId} name="variant" className="field-control" defaultValue="">
              <option value="">Semua varian tanpa stok khusus</option>
              {variants.map((variant) => <option key={variant}>{variant}</option>)}
            </select>
            <span className="font-normal text-muted">Jika ada stok khusus untuk suatu varian, hanya stok varian itu yang berkurang.</span>
          </label>}
        </>
      )}
      <label className="grid gap-1.5 text-sm font-semibold">
        Harga jual per unit SK (Rp)
        <RupiahInput name="unitPrice" defaultValue={item?.unitPrice ?? ""} placeholder="Opsional" />
        <span className="font-normal text-muted">Kosongkan untuk mengikuti harga umum atau mengisi harga saat membuat nota.</span>
      </label>
      <div className="grid grid-cols-2 gap-3">
        {!item && <label className="grid gap-1.5 text-sm font-semibold">
          Stok awal (pcs)
          <input name="initial" type="number" min="0" max="999999999" className="field-control" required defaultValue="0" inputMode="numeric" />
        </label>}
        <label className="grid gap-1.5 text-sm font-semibold">
          Stok minimum (pcs)
          <input name="minimum" type="number" min="0" max="999999999" className="field-control" required defaultValue={item?.minimum ?? 0} inputMode="numeric" />
        </label>
      </div>
      <label className="grid gap-1.5 text-sm font-semibold">
        Pengurangan stok per unit SK (pcs)
        <input name="perUnit" type="number" min="1" max="999999" inputMode="numeric" required className="field-control"
          value={rate} onChange={(event) => setRate(event.target.value)} />
        <span className="font-normal text-muted" aria-live="polite">
          {parseStock(rate) && Number(rate) <= 999999 ? `Jika 3 unit selesai, stok berkurang ${formatStock(Number(rate) * 3)}.` : "Masukkan jumlah minimal 1 pcs."}
        </span>
      </label>
      {item && <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" name="active" value="1" defaultChecked={!!item.active} className="size-4 accent-accent" />
        Stok aktif
      </label>}
    </>
  );
}

function MovementFields({ item, action }: { item: StockItem; action: "masuk" | "opname" }) {
  const [value, setValue] = useState("");
  const amount = parseStock(value);
  const after = amount === null ? null : action === "opname" ? amount : item.balance + amount;
  return (
    <>
      <div className="rounded-lg bg-surface p-3">
        <p className="font-bold wrap-anywhere">{item.name}</p>
        <p className="mt-1 text-sm text-muted">Stok saat ini {formatStock(item.balance)}</p>
      </div>
      <label className="grid gap-1.5 text-sm font-semibold">
        {action === "opname" ? "Jumlah fisik" : "Jumlah masuk"} (pcs)
        <input className="field-control" name="amount" type="number" inputMode="numeric" min={action === "masuk" ? 1 : 0}
          max="999999999" value={value} required placeholder="0" onChange={(event) => setValue(event.target.value)} />
      </label>
      <label className="grid gap-1.5 text-sm font-semibold">
        {action === "opname" ? "Alasan penyesuaian" : "Catatan (opsional)"}
        <textarea name="note" className="field-control" maxLength={300} rows={2} required={action === "opname"} />
      </label>
      {after !== null && <p className={`text-sm font-semibold ${after < 0 ? "text-red-800" : ""}`} aria-live="polite">
        Stok setelah disimpan · {formatStock(after)}
      </p>}
    </>
  );
}

export function StockDialog({ editor, products, close }: {
  editor: StockEditor; products: StockProduct[]; close: (message?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const item = editor.action === "create" ? undefined : editor.item;
  const title = editor.action === "create" ? "Tambah produk" : editor.action === "edit" ? "Edit stok" : movementNames[editor.action];
  useEffect(() => {
    const current = dialog.current!;
    current.showModal();
    return () => current.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    form.set("action", editor.action);
    if (item) {
      form.set("id", String(item.id));
      form.set("revision", String(item.revision));
    }
    setPending(true);
    setError("");
    try {
      const result = await saveStock(form);
      if ("error" in result) setError(result.error);
      else close(result.message);
    } catch {
      setError("Sambungan terputus. Periksa riwayat stok sebelum mencoba kembali.");
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} className="operator-dialog" aria-labelledby="stock-title"
      onCancel={(event) => { event.preventDefault(); if (!pending) close(); }}>
      <form onSubmit={submit}>
        <fieldset className="grid min-w-0 gap-4" disabled={pending}>
          <h2 id="stock-title" className="text-xl font-bold">{title}</h2>
          {editor.action === "create" || editor.action === "edit"
            ? <ItemFields item={item} products={products} />
            : <MovementFields item={editor.item} action={editor.action} />}
          {error && <p role="alert" className="form-error">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="action-secondary" onClick={() => close()}>Batal</button>
            <button type="submit" className="action-primary">{pending ? "Menyimpan…" : "Simpan"}</button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}
