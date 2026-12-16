import { SASH_SLOTS } from "@/lib/catalog";
import { formatSize } from "@/lib/order-values";
import type { Job } from "@/lib/orders";

export function jobSpecificationRows(job: Job) {
  return [
    ...(job.hasDimensions ? [{ label: "Ukuran", value: formatSize(job.width, job.height, job.unit) }] : []),
    ...(job.specifications.details ?? []),
    ...(job.specifications.sizes ?? []).map(({ position, width, height, unit }) => ({
      label: `Ukuran ${position.toLowerCase()}`, value: formatSize(Number(width), Number(height), unit),
    })),
    ...SASH_SLOTS.flatMap((slot) => {
      const text = job.specifications.sash?.[slot];
      return text ? [{ label: `Selempang ${slot}`, value: text }] : [];
    }),
    ...(job.notes ? [{ label: "Catatan", value: job.notes }] : []),
  ];
}
