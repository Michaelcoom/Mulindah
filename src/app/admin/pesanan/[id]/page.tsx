import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminForm } from "@/components/admin-form";
import { requireRole } from "@/lib/auth";
import { formatRupiah, PAYMENT_METHOD, PRODUCTION_STATUS } from "@/lib/order-values";
import { readInvoice, readNonnegativeInteger, readOrder, readProductTypes } from "@/lib/orders";
import { saveCorrection } from "./actions";
import { ProductFields } from "./product-fields";

export const metadata: Metadata = { title: "Koreksi pesanan" };

export default async function CorrectionPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("admin");
  const id = readNonnegativeInteger((await params).id);
  if (!id) notFound();
  const result = await readOrder(id);
  if (!result) notFound();
  const { order, jobs } = result;
  const billing = await readInvoice(id);
  const invoice = billing?.invoice;
  const products = await readProductTypes(true);

  return (
    <>
      <Link href={`/pesanan/${id}`} className="action-secondary mb-4">Detail pesanan</Link>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Koreksi pesanan</h1>
      <p className="mt-2 text-muted wrap-anywhere">{order.customerName}</p>
      <p className="mb-5 mt-1 text-sm text-muted">Menandai SK sebagai Diambil akan menghapus file unggahan.</p>
      <AdminForm action={saveCorrection.bind(null, id)} submit="Simpan koreksi">
        <input type="hidden" name="revision" value={order.updatedAt} />
        <section aria-label="Pelanggan" className="panel grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
          <TextField name="customer" label="Nama pelanggan" value={order.customerName} max={120} />
          <TextField name="phone" label="No. HP" value={order.phoneNumber} max={32} type="tel" />
        </section>
        {jobs.map((job) => (
          <fieldset key={job.id} className="panel min-w-0 gap-3 p-4 sm:p-5" aria-label={job.id}>
            <h2 className="mb-3 text-lg font-bold">{job.id}</h2>
            <input type="hidden" name={`${job.id}:revision`} value={job.updatedAt} />
            <div className="grid gap-3 sm:grid-cols-2">
              <ProductFields jobId={job.id} productId={job.productTypeId} optionId={job.optionId} products={products}
                key={`${job.productTypeId}-${job.optionId}`} />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <NumberField name={`${job.id}:width`} label="Lebar" value={job.width} step="any" />
              <NumberField name={`${job.id}:height`} label="Tinggi" value={job.height} step="any" />
              <TextField name={`${job.id}:unit`} label="Satuan" value={job.unit} max={12} />
              <NumberField name={`${job.id}:quantity`} label="Jumlah" value={job.quantity} min={1} />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="grid gap-1.5 text-sm font-semibold">
                Status produksi
                <select name={`${job.id}:status`} aria-label="Status produksi" className="field-control" defaultValue={job.productionStatus}>
                  {Object.entries(PRODUCTION_STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <TextField name={`${job.id}:designer`} label="Designer" value={job.designerUsername} max={48} />
              <TextField name={`${job.id}:operator`} label="Dicetak oleh" value={job.printedBy ?? ""} max={80} optional />
              {billing && <NumberField name={`${job.id}:price`} label="Harga satuan (Rp)" value={billing.prices.get(job.id)} />}
            </div>
          </fieldset>
        ))}
        {invoice && (
          <section aria-labelledby="correction-invoice" className="panel grid gap-3 p-4 sm:p-5">
            <h2 id="correction-invoice" className="text-lg font-bold">Nota {invoice.id}</h2>
            <p className="text-sm text-muted">Total tersimpan {formatRupiah(invoice.total)}. Total dan status pembayaran dihitung saat disimpan.</p>
            <input type="hidden" name="invoiceRevision" value={invoice.updatedAt} />
            <div className="grid gap-3 sm:grid-cols-2">
              <NumberField name="paid" label="Jumlah dibayar (Rp)" value={invoice.paid} />
              <label className="grid gap-1.5 text-sm font-semibold">
                Jenis pembayaran
                <select aria-label="Jenis pembayaran" name="method" className="field-control" defaultValue={invoice.paymentMethod ?? ""}>
                  <option value="">Pilih jenis</option>
                  {Object.entries(PAYMENT_METHOD).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </div>
          </section>
        )}
        <label className="panel grid gap-1.5 p-4 text-sm font-semibold sm:p-5">
          Alasan koreksi
          <textarea name="reason" maxLength={500} rows={2} className="field-control" />
          <span className="font-normal text-muted">Wajib diisi jika menandai pengambilan sebelum pelunasan.</span>
        </label>
      </AdminForm>
    </>
  );
}

function TextField({ name, label, value, max, type = "text", optional = false }: {
  name: string; label: string; value: string; max: number; type?: string; optional?: boolean;
}) {
  return <label className="grid gap-1.5 text-sm font-semibold">{label}
    <input name={name} type={type} className="field-control" defaultValue={value} maxLength={max} required={!optional} />
  </label>;
}

function NumberField({ name, label, value, min = 0, step = "1" }: {
  name: string; label: string; value?: number; min?: number; step?: string;
}) {
  return <label className="grid gap-1.5 text-sm font-semibold">{label}
    <input name={name} type="number" min={min} step={step} required defaultValue={value} className="field-control" />
  </label>;
}
