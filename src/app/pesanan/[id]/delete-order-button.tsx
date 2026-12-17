"use client";

import { useActionState, useRef } from "react";
import { deleteOrder } from "@/app/admin/pesanan/[id]/actions";
import { formatRupiah } from "@/lib/order-values";

export function DeleteOrderButton({ id, number, customer, count, paid, version }: {
  id: number; number: string; customer: string; count: number; paid: number; version: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, submit, pending] = useActionState(deleteOrder.bind(null, id, version), "");
  return (
    <>
      <button type="button" className="action-secondary border-red-200 text-red-800 hover:border-red-700 hover:text-red-900"
        onClick={() => dialog.current?.showModal()}>Hapus pesanan</button>
      <dialog ref={dialog} className="operator-dialog" aria-labelledby="delete-title"
        onCancel={(event) => { if (pending) event.preventDefault(); }}>
        <form action={submit} className="grid gap-4">
          <div>
            <h2 id="delete-title" className="text-xl font-bold">Hapus pesanan {number}?</h2>
            <p className="mt-1 font-semibold wrap-anywhere">{customer}</p>
          </div>
          <p className="text-sm">Semua data pesanan ini akan dihapus permanen, termasuk {count} SK, file,
            nota, pembayaran, dan riwayat. Transaksi juga akan dihapus dari rekap dan Excel.</p>
          {paid > 0 && <p className="form-error">Pembayaran {formatRupiah(paid)} sudah tercatat.
            Menghapus pesanan tidak mengembalikan uang pelanggan.</p>}
          {error && <p role="alert" className="form-error">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="action-secondary" disabled={pending} onClick={() => dialog.current?.close()}>Batal</button>
            <button type="submit" name="confirm" value={id} className="action-primary bg-red-700 hover:bg-red-800" disabled={pending}>
              {pending ? "Menghapus…" : "Hapus permanen"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
