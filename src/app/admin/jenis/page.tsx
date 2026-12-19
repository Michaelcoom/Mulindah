import type { Metadata } from "next";
import Link from "next/link";
import { AdminForm } from "@/components/admin-form";
import { RupiahInput } from "@/components/rupiah-input";
import { StatusBadge } from "@/components/status-badge";
import { requireRole } from "@/lib/auth";
import { readProductTypes } from "@/lib/orders";
import { formatRupiah } from "@/lib/order-values";
import { saveOption, saveType } from "./actions";

export const metadata: Metadata = { title: "Jenis dan subjenis" };

export default async function CatalogPage() {
  await requireRole("admin");
  const products = await readProductTypes(true, undefined, true);
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Jenis dan subjenis</h1>
      <p className="mt-2 text-sm text-muted">
        Harga satuan otomatis terisi di nota baru. Urutan prioritas harga adalah varian stok, subjenis, stok umum, lalu jenis.
        Kosongkan harga jika ingin Kasir mengisinya sendiri. Kelola ukuran dan harga cetak foto di{" "}
        <Link className="font-semibold text-accent underline" href="/admin/ukuran-foto">Ukuran foto</Link>.
      </p>
      <section aria-labelledby="new-type" className="panel mt-5 p-4 sm:p-5">
        <h2 id="new-type" className="mb-4 text-xl font-bold">Tambah jenis</h2>
        <AdminForm action={saveType.bind(null, null)} submit="Tambah jenis" resetOnSuccess>
          <CatalogFields label="Nama jenis baru" active />
        </AdminForm>
      </section>
      <section aria-label="Daftar jenis" className="mt-5 grid gap-3">
        {products.map((product) => (
          <details key={product.id} className="panel px-4 py-3 sm:px-5">
            <summary className="cursor-pointer rounded px-1 py-1.5">
              <span className="ml-2 mr-2 inline-block font-bold">{product.name}</span>
              <StatusBadge tone={product.active ? "success" : "neutral"} label={product.active ? "Aktif" : "Nonaktif"} />
              {product.unitPrice != null && <span className="ml-2 text-sm font-semibold">{formatRupiah(product.unitPrice)}</span>}
              {product.requiresDesign === 0 && <span className="ml-2 text-sm text-muted">Langsung ke cetak</span>}
            </summary>
            <div className="mt-3 grid gap-5 border-t border-line pt-4">
              <AdminForm action={saveType.bind(null, product.id)} submit="Simpan jenis" compact>
                <CatalogFields key={`${product.name}-${product.active}-${product.unitPrice}`} label="Nama jenis"
                  name={product.name} active={Boolean(product.active)} price={product.unitPrice} />
              </AdminForm>
              <section aria-label={`Subjenis ${product.name}`} className="grid gap-4 border-t border-line pt-4">
                <h2 className="font-bold">Subjenis</h2>
                {product.options.map((option) => (
                  <div key={option.id} className="rounded-lg border border-line p-3">
                    <AdminForm action={saveOption.bind(null, product.id, option.id)} submit="Simpan subjenis" compact>
                      <CatalogFields key={`${option.name}-${option.active}-${option.unitPrice}`} label="Nama subjenis"
                        name={option.name} active={Boolean(option.active)} price={option.unitPrice} />
                    </AdminForm>
                  </div>
                ))}
                <AdminForm action={saveOption.bind(null, product.id, null)} submit="Tambah subjenis" resetOnSuccess compact>
                  <CatalogFields label="Nama subjenis baru" active />
                </AdminForm>
              </section>
            </div>
          </details>
        ))}
      </section>
    </>
  );
}

function CatalogFields({ label, name = "", active, price }: { label: string; name?: string; active: boolean; price?: number | null }) {
  return (
    <div className="grid max-w-3xl gap-3 sm:grid-cols-2 sm:items-end lg:grid-cols-[1fr_1fr_auto]">
      <label className="grid gap-1.5 text-sm font-semibold">
        {label}
        <input name="name" defaultValue={name} required maxLength={80} className="field-control" />
      </label>
      <label className="grid gap-1.5 text-sm font-semibold">
        Harga satuan (Rp)
        <RupiahInput name="unitPrice" defaultValue={price ?? ""} placeholder="Opsional" />
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
        <input name="active" type="checkbox" defaultChecked={active} className="size-4 accent-accent" />
        Aktif untuk pesanan baru
      </label>
    </div>
  );
}
