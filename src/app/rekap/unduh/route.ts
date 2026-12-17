import writeXlsxFile, { type Row } from "write-excel-file/node";
import { requireRole } from "@/lib/auth";
import { formatDate, PAYMENT_METHOD, PAYMENT_STATUS } from "@/lib/order-values";
import { recapPeriod, RECAP_PERIODS } from "@/lib/recap-period";
import { readTransactionRecap, transactionLabels } from "@/lib/transaction-recap";

const heading = (value: string) => ({ value, backgroundColor: "#805016", textColor: "#FFFFFF", fontWeight: "bold" as const });
const amount = (value: number) => ({ value, format: '"Rp" #,##0;[Red]-"Rp" #,##0;"Rp" 0' });

export async function GET(request: Request) {
  await requireRole("admin", "kasir");
  const range = recapPeriod(Object.fromEntries(new URL(request.url).searchParams));
  const recap = await readTransactionRecap(range.start, range.end, null);
  const summary: Row[] = [
    [heading("Mulindah"), heading("Rekap transaksi")],
    [RECAP_PERIODS[range.period], range.label],
    ["Jumlah nota", recap.invoiceCount],
    ["Total nilai nota", amount(recap.invoiceTotal)],
    ["Pembayaran bersih tercatat", range.end > recap.paymentHistoryStart ? amount(recap.paymentTotal) : "Tidak tersedia"],
    ["Sisa Bon Spesial dari nota periode ini", amount(recap.bonTotal)],
  ];
  if (range.start < recap.paymentHistoryStart) summary.push(["Riwayat pembayaran mulai", formatDate(recap.paymentHistoryStart)]);
  if (range.end > recap.paymentHistoryStart) {
    summary.push([], ["Jenis pembayaran", "Masuk", "Pengurang", "Bersih"].map(heading));
    for (const method of recap.methods) {
      summary.push([method.label, amount(method.received), amount(method.deducted), amount(method.net)]);
    }
  }
  const rows: Row[] = [
    ["Waktu (UTC+8)", "Nota", "Pelanggan", "Transaksi", "Status nota saat ini", "Jenis pembayaran", "Nilai nota",
      "Pembayaran bersih", "Sisa Bon Spesial", "Akun"].map(heading),
  ];
  for (const entry of recap.transactions) {
    rows.push([
      { value: (entry.date + 8 * 3600000) / 86400000 + 25569, format: "dd/mm/yyyy hh:mm" },
      entry.invoiceId, { value: entry.customer, type: String }, transactionLabels[entry.kind], entry.status === "batal" ? "Dibatalkan" : PAYMENT_STATUS[entry.status],
      entry.method ? PAYMENT_METHOD[entry.method] : null, entry.kind === "invoice" ? amount(entry.amount) : null,
      entry.kind === "invoice" ? null : amount(entry.amount), entry.bon ? amount(entry.bon) : null, entry.actor,
    ]);
  }
  const file = await writeXlsxFile([
    { sheet: "Ringkasan", data: summary, columns: [42, 36, 23, 23].map((width) => ({ width })) },
    { sheet: "Transaksi", data: rows, stickyRowsCount: 1,
      autoFilter: rows.length > 1 && { from: { row: 1, column: 1 }, to: { row: rows.length, column: rows[0].length } },
      columns: [22, 22, 35, 24, 23, 23, 21, 23, 22, 22].map((width) => ({ width })) },
  ]).toArrayBuffer();
  return new Response(file, { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="Rekap-Mulindah-${range.period}-${range.date}.xlsx"`,
    "Cache-Control": "private, no-store",
  } });
}
