import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Receipt, ReceiptSheet } from "@/components/receipt";
import { WorkSheetContent } from "@/components/work-sheet-content";
import { requireRole } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { readOrder } from "@/lib/orders";
import { readOperatorReprint, readPrintBatch } from "@/lib/production";
import { PHOTO_KEY } from "@/lib/catalog";

export const metadata: Metadata = { title: "Cetak SK" };

export default async function PrintJobPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ cetakan?: string | string[]; semua?: string; ulang?: string }>;
}) {
  const user = await requireRole("admin", "kasir", "cetak", "photographer");
  const { id } = await params;
  const db = await getDatabase();
  let operatorPrint: { id: number; name: string; opened: boolean } | undefined;
  let selected: Set<string> | undefined;
  if (user.role === "cetak") {
    const { cetakan, ulang } = await searchParams;
    if (ulang === "1") {
      const reprint = await readOperatorReprint(db, id);
      if (!reprint) notFound();
      const result = await readOrder(reprint.orderId);
      const items = result?.jobs.filter((item) => item.sheetId === id);
      if (!result || !items?.length || items.some((item) => item.catalogKey === PHOTO_KEY)) notFound();
      return (
        <Receipt kind="sk" id={id} orderId={reprint.orderId} operatorPrint={{ reprint }}>
          <WorkSheetContent order={result.order} items={items} />
          <p className="receipt-section text-center font-bold">Cetak ulang ke-{reprint.number}</p>
        </Receipt>
      );
    }
    const printId = typeof cetakan === "string" ? Number(cetakan) : 0;
    if (!Number.isSafeInteger(printId) || printId < 1) notFound();
    const tickets = await readPrintBatch(db, user.id, id, printId);
    if (!tickets.length || tickets.some((entry) => !entry.opened && !entry.eligible)) notFound();
    selected = new Set(tickets.map((ticket) => ticket.jobId));
    operatorPrint = { id: printId, name: tickets[0].operator, opened: tickets[0].opened !== null };
  }
  const orderId = await db.value("SELECT order_id FROM jobs WHERE id = ?", id) as number | undefined;
  if (!orderId) notFound();
  const result = await readOrder(orderId);
  const job = result?.jobs.find((entry) => entry.id === id);
  if (!result || !job) notFound();
  if (user.role === "photographer" && (result.order.createdBy !== user.id || result.jobs.some((item) => item.catalogKey !== PHOTO_KEY))) notFound();
  if (user.role === "cetak" && result.jobs.some((item) => selected?.has(item.sheetId) && item.catalogKey === PHOTO_KEY)) notFound();
  const groups = Map.groupBy(result.jobs, (item) => item.sheetId);
  const items = groups.get(job.sheetId)!;
  const all = selected ? selected.size > 1 : user.role !== "photographer" && (await searchParams).semua === "1";
  const batch = all ? {
    revision: result.order.updatedAt,
    sheets: Array.from(groups, ([sheetId, lines]) => sheetId === job.sheetId || (selected && !selected.has(sheetId)) ? null : (
      <ReceiptSheet kind="sk" id={sheetId} key={sheetId}>
        <WorkSheetContent order={result.order} items={lines} operator={operatorPrint?.name} />
      </ReceiptSheet>
    )),
  } : undefined;
  return (
    <Receipt kind="sk" id={job.sheetId} orderId={orderId} operatorPrint={operatorPrint} batch={batch}>
      <WorkSheetContent order={result.order} items={items} operator={operatorPrint?.name} />
    </Receipt>
  );
}
