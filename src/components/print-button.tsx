"use client";

import { useRef, useState } from "react";
import { openOperatorPrint, recordReceiptPrint } from "@/app/print-actions";

export function PrintButton({ kind, id, operatorPrint, batchRevision }: {
  kind: "nota" | "sk"; id: string; operatorPrint?: { id: number; opened: boolean }; batchRevision?: number;
}) {
  const printing = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(operatorPrint?.opened ?? false);

  async function print() {
    if (printing.current || opened) return;
    printing.current = true;
    setPending(true);
    setError(null);
    try {
      const result = operatorPrint ? await openOperatorPrint(id, operatorPrint.id) : await recordReceiptPrint(kind, id, batchRevision);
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
          {pending ? "Menyiapkan…" : kind === "nota" ? "Cetak nota" : batchRevision !== undefined ? "Cetak semua SK" : "Cetak SK"}
        </button>
      )}
      {error && <p role="alert" className="form-error basis-full">{error}</p>}
    </>
  );
}
