"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { finishPhotoPrint } from "@/app/scan/actions";
import { printReceipt } from "./print-receipt";

export function PhotoPrint({ sheetId, revision, count, hasInvoice, finished }: {
  sheetId: string; revision: number; count: number; hasInvoice: boolean; finished: boolean;
}) {
  const router = useRouter();
  const [state, submit, pending] = useActionState(finishPhotoPrint.bind(null, sheetId, revision), { error: null });
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);

  // Kasir saves the nota and Pick-Up scans the SK on other devices.
  useEffect(() => {
    if (hasInvoice && !finished) return;
    const check = () => { if (!document.hidden) router.refresh(); };
    const timer = window.setInterval(check, 10000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [hasInvoice, finished, router]);

  async function print() {
    if (printing) return;
    setPrinting(true);
    setPrintError(null);
    try {
      setPrintError(await printReceipt({ kind: "sk", id: sheetId }));
    } finally {
      setPrinting(false);
    }
  }

  return (
    <form action={submit} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface p-4">
      <div className="text-sm">
        <p className="font-semibold">{sheetId} · {count} item</p>
        <p className="text-muted" role="status">
          {!hasInvoice ? "Selesai cetak aktif setelah Kasir membuat nota." : finished ? "Menunggu pemindaian SK di Pick-Up." :
            "Setelah semua item selesai dicetak, serahkan SK ke Pick-Up untuk dipindai."}
        </p>
      </div>
      <div className="flex gap-2">
        <button type="button" className="action-secondary px-3" disabled={pending || printing} onClick={print}>
          {printing ? "Menyiapkan…" : "Cetak SK"}
        </button>
        {!finished && (
          <button type="submit" className="action-primary px-3 disabled:cursor-not-allowed" disabled={!hasInvoice || pending || printing}>
            {pending ? "Menyimpan…" : "Selesai cetak"}
          </button>
        )}
      </div>
      {printError && <p role="alert" className="form-error basis-full">{printError}</p>}
      {state.error && <p role="alert" className="form-error basis-full">{state.error}</p>}
    </form>
  );
}
