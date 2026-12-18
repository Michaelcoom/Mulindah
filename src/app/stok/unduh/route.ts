import writeXlsxFile, { type Row } from "write-excel-file/node";
import { requireRole } from "@/lib/auth";
import { readStock } from "@/lib/inventory";
import { formatDate } from "@/lib/order-values";
import { stockStatus } from "@/lib/stock-values";

export async function GET() {
  await requireRole("admin");
  const items = await readStock();
  const rows: Row[] = [
    ["Mulindah", "Stok produk jadi", formatDate(Date.now())],
    ["Produk", "Varian", "Pengurangan per unit SK (pcs)", "Stok (pcs)", "Minimum (pcs)", "Status", "Jumlah fisik"].map((value) =>
      ({ value, backgroundColor: "#805016", color: "#FFFFFF", fontWeight: "bold" as const })),
  ];
  for (const item of items) {
    if (!item.active && !item.balance) continue;
    rows.push([
      { value: item.category, type: String }, { value: item.variant || "Umum", type: String }, item.perUnit,
      { value: item.balance, type: Number, format: "#,##0;[Red]-#,##0;0" }, item.minimum,
      (item.active ? "" : "Nonaktif · ") + stockStatus(item.balance, item.minimum), null,
    ]);
  }
  const file = await writeXlsxFile(rows, {
    sheet: "Stok", stickyRowsCount: 2, columns: [38, 24, 34, 18, 18, 24, 18].map((width) => ({ width })),
  }).toArrayBuffer();
  return new Response(file, { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": 'attachment; filename="Stok-Mulindah.xlsx"',
    "Cache-Control": "private, no-store",
  } });
}
