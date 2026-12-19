import type { Metadata } from "next";
import { AdminForm } from "@/components/admin-form";
import { RupiahInput } from "@/components/rupiah-input";
import { StatusBadge } from "@/components/status-badge";
import { WorkspaceHeader } from "@/components/workspace-header";
import { requireRole } from "@/lib/auth";
import { formatRupiah } from "@/lib/order-values";
import { PRINT_PRICES, SIZE_SERVICES } from "@/lib/photo";
import { readPhotoSizes } from "@/lib/photo-sizes";
import { updateSize } from "./actions";
import { AddSize } from "./add-size";

export const metadata: Metadata = { title: "Ukuran foto" };

export default async function PhotoSizesPage() {
  const user = await requireRole("admin");
  const sizes = await readPhotoSizes();
  return (
    <>
      <WorkspaceHeader user={user} page="photoSizes" />
      <main className="page-wrap">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Ukuran foto</h1>
        <p className="mt-2 text-sm text-muted">Pilih ukuran untuk mengubah harga atau menonaktifkannya. Harga pada nota yang sudah disimpan tetap sama.</p>
        <section aria-label="Tambah ukuran foto" className="panel my-5 p-4 sm:p-5">
          <AddSize />
        </section>
        <div className="grid items-start gap-4 lg:grid-cols-3">
          {SIZE_SERVICES.map((service) => (
            <section key={service} aria-label={service} className="panel min-w-0 divide-y divide-line">
              <div className="p-4">
                <h2 className="text-lg font-bold">{service}</h2>
                {service === "Pas Foto" && <p className="mt-1 text-sm text-muted">
                  Berlaku untuk sesi dan cetak pas foto. Express {formatRupiah(PRINT_PRICES.Express)}, Reguler {formatRupiah(PRINT_PRICES.Reguler)} per lembar.
                </p>}
              </div>
              {sizes.filter((size) => size.service === service).map(({ id, name, unitPrice, active }) => (
                <details key={id}>
                  <summary className="cursor-pointer rounded-lg p-4 text-sm hover:bg-surface">
                    {unitPrice !== null && <span className="float-right ml-2 tabular-nums">{formatRupiah(unitPrice)}</span>}
                    <strong className="mr-2 wrap-anywhere">{name}</strong>
                    {!active && <StatusBadge tone="neutral" label="Nonaktif" />}
                  </summary>
                  <div className="px-4 pb-4">
                    <AdminForm action={updateSize.bind(null, service, id)} submit="Simpan ukuran" compact>
                      {unitPrice !== null && <label className="grid gap-1.5 text-sm font-semibold">Harga per lembar (Rp)
                        <RupiahInput key={unitPrice} name="unitPrice" required defaultValue={unitPrice} />
                      </label>}
                      <label className="flex items-center gap-2 text-sm font-semibold">
                        <input key={active} name="active" type="checkbox" defaultChecked={Boolean(active)} className="size-4 accent-accent" />
                        Aktif untuk pesanan baru
                      </label>
                    </AdminForm>
                  </div>
                </details>
              ))}
            </section>
          ))}
        </div>
      </main>
    </>
  );
}
