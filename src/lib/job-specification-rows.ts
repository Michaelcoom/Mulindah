import { SASH_SLOTS, type SashSlot } from "@/lib/catalog";
import { formatSize } from "@/lib/order-values";
import { printLayout } from "@/lib/print-pricing";
import type { Job } from "@/lib/orders";

type SpecificationRow = { label: string; value: string; sashSlot?: SashSlot };

export function jobSpecificationRows(job: Job): SpecificationRow[] {
  const roll = job.hasDimensions && !job.specifications.values?.["lebar-bahan"] ? printLayout(job.catalogKey, job)?.roll : null;
  const konter = job.specifications.values?.konter;
  return [
    ...(job.hasDimensions ? [{ label: "Ukuran", value: formatSize(job.width, job.height, job.unit) }] : []),
    ...(roll ? [{ label: "Lebar bahan", value: `L${roll}` }] : []),
    ...(typeof konter === "boolean" ? [{ label: "Konter", value: konter ? "Ya" : "Tidak" }] : []),
    ...(job.specifications.details ?? []),
    ...(job.specifications.sizes ?? []).map(({ position, width, height, unit }) => ({
      label: `Ukuran ${position.toLowerCase()}`, value: formatSize(Number(width), Number(height), unit),
    })),
    ...SASH_SLOTS.flatMap((slot) => {
      const text = job.specifications.sash?.[slot];
      return text ? [{ label: `Selempang ${slot}`, value: text, sashSlot: slot }] : [];
    }),
    ...(job.notes ? [{ label: "Catatan", value: job.notes }] : []),
  ];
}
