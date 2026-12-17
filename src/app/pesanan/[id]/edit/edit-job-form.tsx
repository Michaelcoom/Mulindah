"use client";

import { useActionState } from "react";
import { ProductFields } from "@/components/product-fields";
import type { Job, ProductType } from "@/lib/orders";
import { saveJobRevision } from "../../actions";

export function EditJobForm({ job, products, order, customerLocked }: {
  job: Job; products: ProductType[]; customerLocked: boolean;
  order: { id: number; customerName: string; phoneNumber: string; updatedAt: number; invoiceId: string | null };
}) {
  const [state, submit, pending] = useActionState(saveJobRevision.bind(null, order.id, job.id), { error: null });
  return (
    <form action={submit}>
      <input type="hidden" name="revision" value={order.updatedAt} />
      <input type="hidden" name={`${job.id}:revision`} value={job.updatedAt} />
      <fieldset disabled={pending} className="panel grid min-w-0 gap-4 p-4 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-semibold">Nama pelanggan
            <input className="field-control" name="customer" required maxLength={120} readOnly={customerLocked} defaultValue={order.customerName} />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">No. HP (opsional)
            <input className="field-control" name="phone" type="tel" maxLength={32} readOnly={customerLocked} defaultValue={order.phoneNumber} />
          </label>
        </div>
        <ProductFields job={job} products={products} />
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
          <label className="grid content-start gap-1.5 text-sm font-semibold">Jumlah
            <input className="field-control" type="number" name={`${job.id}:quantity`} required min={1} step={1} defaultValue={job.quantity} />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">Catatan
            <textarea className="field-control" name={`${job.id}:notes`} rows={2} maxLength={1000} defaultValue={job.notes} />
          </label>
        </div>
        {order.invoiceId && (
          <label className="flex items-start gap-3 rounded-lg bg-amber-100 p-4 text-sm text-amber-950">
            <input type="checkbox" className="mt-1 size-4 shrink-0" name="voidInvoice" value={order.invoiceId} required />
            <span>Batalkan <strong>{order.invoiceId}</strong> untuk seluruh pesanan. Kasir harus menarik nota lama, mengembalikan seluruh pembayaran,
              dan membuat nota baru. Nomor SK tetap sama.</span>
          </label>
        )}
        {state.error && <p role="alert" className="form-error">{state.error}</p>}
        <button className="action-primary justify-self-start" type="submit">{pending ? "Menyimpan…" : "Simpan revisi SK"}</button>
      </fieldset>
    </form>
  );
}
