import type { ReactNode } from "react";
import Link from "next/link";
import { PrintButton } from "@/components/print-button";

export function Receipt({ kind, id, orderId, operatorPrint, children }: {
  kind: "nota" | "sk"; id: string; orderId: number; operatorPrint?: { id: number; opened: boolean }; children: ReactNode;
}) {
  return (
    <main className="receipt-preview">
      <div className="receipt-controls flex flex-wrap items-center justify-between gap-3">
        <Link href={operatorPrint ? "/dashboard/cetak" : `/pesanan/${orderId}`} className="action-secondary">
          {operatorPrint ? "Kembali ke antrean" : "Detail pesanan"}
        </Link>
        <PrintButton kind={kind} id={id} operatorPrint={operatorPrint} key={operatorPrint?.id ?? id} />
      </div>
      <article className="receipt-sheet" aria-label={`Dokumen ${id}`}>
        <header className="receipt-header">
          <p className="receipt-shop">Mulindah</p>
          <h1>{kind === "nota" ? "Nota" : "Surat Kerja"}</h1>
          <p className="font-bold">{id}</p>
        </header>
        {children}
      </article>
    </main>
  );
}

export function ReceiptRow({ label, children }: { label: string; children: ReactNode }) {
  return <div className="receipt-row"><dt>{label}</dt><dd>{children}</dd></div>;
}
