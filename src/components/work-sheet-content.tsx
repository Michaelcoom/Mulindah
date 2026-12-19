import { ReceiptRow } from "@/components/receipt";
import { ReceiptQr } from "@/components/receipt-qr";
import { PHOTO_KEY } from "@/lib/catalog";
import { jobSpecificationRows } from "@/lib/job-specification-rows";
import { PRODUCTION_STATUS } from "@/lib/order-values";
import { formatOrderNumber, type Job, type readOrder } from "@/lib/orders";

type Order = NonNullable<Awaited<ReturnType<typeof readOrder>>>["order"];

export function WorkSheetContent({ order, items, operator }: { order: Order; items: Job[]; operator?: string }) {
  const job = items[0];
  return (
    <>
      <dl className="receipt-section">
        <ReceiptRow label="Pesanan">{formatOrderNumber(order.id)}</ReceiptRow>
        <ReceiptRow label="Pelanggan">{order.customerName}</ReceiptRow>
        {order.phoneNumber && <ReceiptRow label="No. HP">{order.phoneNumber}</ReceiptRow>}
        <ReceiptRow label="Nota">{order.invoiceId ?? "—"}</ReceiptRow>
      </dl>
      {items.map((job, index) => (
        <dl key={job.id} className="receipt-section">
          <ReceiptRow label={items.length > 1 ? `Item ${index + 1}` : "Jenis"}><strong>{job.product}{job.option && ` · ${job.option}`}</strong></ReceiptRow>
          <ReceiptRow label={job.specifications.values?.category === "Foto" ? "Jumlah sesi" : "Jumlah"}>{job.quantity}</ReceiptRow>
          {jobSpecificationRows(job).map(({ label, value, sashSlot }, index) => {
            if (!sashSlot) return <ReceiptRow key={`${label}-${index}`} label={label}>{value}</ReceiptRow>;
            return (
              <div key={sashSlot} className="receipt-row receipt-sash-row">
                <dt>{sashSlot}</dt>
                <dd>{value}</dd>
              </div>
            );
          })}
          <ReceiptRow label="Produksi">{PRODUCTION_STATUS[job.productionStatus]}</ReceiptRow>
        </dl>
      ))}
      <dl className="receipt-section">
        <ReceiptRow label={job.catalogKey === PHOTO_KEY ? "Foto" : "Designer"}>{job.designerUsername}</ReceiptRow>
        <ReceiptRow label="Dicetak oleh">{operator ?? job.printedBy ?? "—"}</ReceiptRow>
      </dl>
      <div className="receipt-section receipt-qr-list">
        <ReceiptQr jobId={job.sheetId} />
      </div>
    </>
  );
}
