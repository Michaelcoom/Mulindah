"use client";

import { useActionState } from "react";
import { markPhotoReady } from "@/app/scan/actions";

export function PhotoReady({ sheetId, revision, count }: { sheetId: string; revision: number; count: number }) {
  const [state, submit, pending] = useActionState(markPhotoReady.bind(null, sheetId, revision), { error: null });
  return (
    <form action={submit} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface p-4">
      <div className="text-sm">
        <p className="font-semibold">{sheetId} · {count} item</p>
        <p className="text-muted">Setelah semua item selesai, tandai SK ini agar pelanggan bisa mengambilnya di kasir.</p>
      </div>
      <button type="submit" className="action-primary" disabled={pending}>
        {pending ? "Menyimpan…" : "Tandai siap diambil"}
      </button>
      {state.error && <p role="alert" className="form-error basis-full">{state.error}</p>}
    </form>
  );
}
