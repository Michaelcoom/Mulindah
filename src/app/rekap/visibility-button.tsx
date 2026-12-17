"use client";

import { useState, useTransition } from "react";
import { setRecapHidden } from "./actions";

export function VisibilityButton({ invoice, id, invoiceId, hidden }: {
  invoice: boolean; id: number; invoiceId: string; hidden: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  const label = invoice ? "nota" : "transaksi";

  function submit() {
    const target = invoice ? `${invoiceId} beserta pembayarannya di semua periode` : `transaksi ini pada ${invoiceId}`;
    if (!window.confirm(hidden ? `Tampilkan kembali ${target} di rekap?` :
      `Sembunyikan ${target} dari rekap dan Excel? SK, nota, dan riwayat tetap tersimpan.`)) return;
    setFailed(false);
    startTransition(async () => {
      try {
        await setRecapHidden(invoice, id, !hidden, invoiceId);
      } catch {
        setFailed(true);
      }
    });
  }

  return (
    <div className="text-right">
      <button type="button" className="min-h-10 cursor-pointer text-sm font-semibold text-accent hover:underline disabled:opacity-50"
        onClick={submit} disabled={pending}>
        {pending ? "Menyimpan…" : `${hidden ? "Pulihkan" : "Sembunyikan"} ${label}`}
      </button>
      {failed && <p role="alert" className="text-sm text-red-800">Gagal menyimpan. Coba lagi.</p>}
    </div>
  );
}
