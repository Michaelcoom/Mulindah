"use client";

import { useRef, useState } from "react";
import { openOperatorPrint, openOperatorReprint, recordReceiptPrint } from "@/app/print-actions";
import type { OperatorReprint } from "@/lib/production";

export type OperatorPrintRequest = { id: number; opened: boolean } | { reprint: OperatorReprint };

export function PrintButton({ kind, id, operatorPrint, batchRevision }: {
  kind: "nota" | "invoice" | "sk"; id: string; operatorPrint?: OperatorPrintRequest; batchRevision?: number;
}) {
  const printing = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(Boolean(operatorPrint && "opened" in operatorPrint && operatorPrint.opened));
  const reprinting = operatorPrint && "reprint" in operatorPrint;

  async function print() {
    if (printing.current || opened) return;
    printing.current = true;
    setPending(true);
    setError(null);
    try {
      const result = reprinting ? await openOperatorReprint(id, operatorPrint.reprint)
        : operatorPrint ? await openOperatorPrint(id, operatorPrint.id) : await recordReceiptPrint(kind === "sk" ? "sk" : "nota", id, batchRevision);
      if (result.error) {
        setError(result.error);
        return;
      }
      if (operatorPrint) setOpened(true);
      window.print();
    } catch {
      setError("Cetak gagal dimulai. Muat ulang halaman dan coba lagi.");
    } finally {
      setPending(false);
      printing.current = false;
    }
  }

  return (
    <>
      {opened ? <p className="text-sm font-semibold text-muted">Dialog cetak sudah dibuka</p> : (
        <button type="button" className="action-primary" disabled={pending} onClick={print}>
          {pending ? "Menyiapkan…" : reprinting ? "Cetak ulang SK" : kind === "nota" ? "Cetak nota" : kind === "invoice" ? "Cetak invoice" : batchRevision !== undefined ? "Cetak semua SK" : "Cetak SK"}
        </button>
      )}
      {error && <p role="alert" className="form-error basis-full">{error}</p>}
    </>
  );
}
