import type { CatalogValues, JobSpecifications, PhotoPrint } from "@/lib/catalog";

export const EDIT_PRICES = {
  "Ganti Warna Latar": 5000, Tulisan: 10000, "Ganti Latar": 15000,
  "Gabung (stitch)": 20000, "Jas/Baju": 25000, "Background/Full Latar": 25000, Scan: 5000,
};
export const BACKGROUND_COLORS = { Merah: "#dc2626", Biru: "#2563eb", Hijau: "#16a34a", Kuning: "#facc15", Putih: "#ffffff" };

// Keep the existing string field so a single edit reads the same on old and new orders.
const EDIT_SEPARATOR = " + ";
const editNames = Object.keys(EDIT_PRICES) as (keyof typeof EDIT_PRICES)[];

export function photoEdits(service: unknown) {
  if (typeof service !== "string") return [];
  const names = service.split(EDIT_SEPARATOR);
  const selected = editNames.filter((name) => names.includes(name));
  // Reject the entire selection if any edit is unknown or repeated.
  return selected.length === names.length ? selected : [];
}

export function hasBackgroundEdit(edits: string[]) {
  return edits.some((name) => name.endsWith("Latar"));
}

export function togglePhotoEdit(values: CatalogValues, name: string): CatalogValues {
  const selected = new Set<string>(photoEdits(values.service));
  if (selected.has(name)) selected.delete(name);
  else selected.add(name);
  const edits = editNames.filter((edit) => selected.has(edit));
  const next: CatalogValues = { category: "Edit", service: edits.join(EDIT_SEPARATOR) };
  if (hasBackgroundEdit(edits) && values.backgroundColor) next.backgroundColor = values.backgroundColor;
  return next;
}

export const SESSION_PRICES = { "Foto Gaya": 50000, "Foto Group": 100000 };
export const PAS_PRICES = { Express: 45000, Reguler: 30000 };
export const PRINT_PRICES = { Express: 4000, Reguler: 3000 };
export const INCLUDED_PRINTS = 2;
export const SIZE_SERVICES = ["Ukuran R", "Canvas", "Pas Foto"] as const;
export type SizeService = (typeof SIZE_SERVICES)[number];
export type PhotoSize = { id: number; service: SizeService; name: string; unitPrice: number | null; active: 0 | 1 };

export function print4RPrice(sizes: PhotoSize[]) {
  return sizes.find((entry) => entry.service === "Ukuran R" && entry.name === "4R")?.unitPrice;
}

// The included 4R and any extra copies of it have their own quantity field.
export function extraSessionSizes(sizes: PhotoSize[]) {
  return sizes.filter((entry) => entry.service === "Ukuran R" && entry.name !== "4R");
}

// An existing line can keep a retired size through an unrelated revision.
export function selectableSizes(sizes: PhotoSize[], previous?: JobSpecifications) {
  return sizes.filter(({ active, service, name }) => {
    if (active) return true;
    const values = previous?.values;
    if (service === "Ukuran R" && values?.category === "Foto" &&
        (values.service === "Foto Gaya" || values.service === "Foto Group")) {
      return name === "4R" ? Number(values.copies4R) > 1 : previous?.photoPrints?.some((row) => row.size === name);
    }
    if (values?.service !== service) return false;
    if (values.category === "Cetak Foto" && values.size === name) return true;
    return previous?.photoPrints?.some((row) => row.size === name);
  });
}

function pricedChoice<T extends Record<string, number>>(prices: T, choice: unknown): choice is keyof T & string {
  return typeof choice === "string" && Object.hasOwn(prices, choice);
}

type PhotoQuote = {
  unitPrice: number;
  specifications: JobSpecifications;
  session?: { copies: number; extra: number; base: number; rate: number };
  printCopies?: number;
};

// Mixed R and Canvas sizes have different rates. Bill the combined price once,
// keeping the physical print count on the job for the SK and inventory.
export function hasCombinedPrice({ values, photoPrints }: JobSpecifications) {
  return values?.category === "Cetak Foto" && values.service !== "Pas Foto" && (photoPrints?.length ?? 0) > 1;
}

export function invoiceQuantity({ specifications, quantity }: { specifications: JobSpecifications; quantity: number }) {
  if (specifications.piecesPerWidth) return Math.ceil(quantity / specifications.piecesPerWidth);
  return hasCombinedPrice(specifications) ? 1 : quantity;
}

function readPrintRows(sizes: PhotoSize[], service: SizeService, prints: unknown) {
  const available = new Map(sizes.filter((entry) => entry.service === service).map((entry) => [entry.name, entry.unitPrice]));
  if (!Array.isArray(prints) || !prints.length || prints.length > available.size) return null;
  const rows: PhotoPrint[] = [];
  let copies = 0;
  let subtotal = 0;
  for (const row of prints) {
    if (!row || typeof row.count !== "string" || !/^\d+$/.test(row.count)) return null;
    const count = Number(row.count);
    const price = available.get(row.size);
    if (count < 1 || price === undefined || (service !== "Pas Foto" && price === null)) return null;
    available.delete(row.size);
    copies += count;
    subtotal += count * (price ?? 0);
    rows.push({ size: row.size, count: String(count) });
  }
  if (!Number.isSafeInteger(copies) || !Number.isSafeInteger(subtotal)) return null;
  const description = rows.map((row) => `${row.size} × ${row.count}`).join(", ");
  return { rows, copies, subtotal, description };
}

// Only the selected branch is saved. Prices and receipt details are always derived from the choices.
export function quotePhoto(sizes: PhotoSize[], input: Record<string, unknown>, prints?: unknown): PhotoQuote | null {
  const { category, service, speed, size, people } = input;
  const values: CatalogValues = {};
  const details: NonNullable<JobSpecifications["details"]> = [];
  const specifications: JobSpecifications = { values, details };
  function add(key: string, label: string, value: string) {
    values[key] = value;
    details.push({ label, value });
  }

  if (category === "Edit") {
    const edits = photoEdits(service);
    if (!edits.length) return null;
    values.category = category;
    add("service", "Edit", edits.join(EDIT_SEPARATOR));
    const color = input.backgroundColor;
    if (hasBackgroundEdit(edits) && color !== undefined) {
      if (typeof color !== "string" || !Object.hasOwn(BACKGROUND_COLORS, color)) return null;
      add("backgroundColor", "Warna latar", color);
    }
    return { unitPrice: edits.reduce((sum, edit) => sum + EDIT_PRICES[edit], 0), specifications };
  }

  if (category === "Foto") {
    values.category = category;
    if (pricedChoice(SESSION_PRICES, service)) {
      add("service", "Sesi", service);
      if (service === "Foto Gaya") {
        if (typeof people !== "string" || !/^[1-5]$/.test(people)) return null;
        add("people", "Jumlah orang", people);
      }
      // Older SKs have no print count. The first 4R is always part of the session.
      const { copies4R = "1" } = input;
      if (typeof copies4R !== "string" || !/^\d+$/.test(copies4R)) return null;
      const copies = Number(copies4R);
      if (!Number.isSafeInteger(copies) || copies < 1) return null;
      const extra = copies - 1;
      const rate = print4RPrice(sizes);
      if (extra && rate == null) return null;
      let unitPrice = SESSION_PRICES[service] + extra * (rate ?? 0);
      values.copies4R = String(copies);
      details.push({ label: "Cetakan per sesi", value: extra ? `${copies} lembar 4R (1 gratis + ${extra} tambahan)` : "1 lembar 4R gratis" });
      if (prints !== undefined) {
        const selection = readPrintRows(extraSessionSizes(sizes), "Ukuran R", prints);
        if (!selection) return null;
        specifications.photoPrints = selection.rows;
        details.push({ label: "Ukuran tambahan per sesi", value: selection.description });
        unitPrice += selection.subtotal;
      }
      if (!Number.isSafeInteger(unitPrice)) return null;
      return { unitPrice, specifications };
    }

    if (service !== "Pas Foto" || (speed !== "Express" && speed !== "Reguler")) return null;
    const selection = readPrintRows(sizes, service, prints);
    if (!selection) return null;
    const { rows, copies: total, description } = selection;
    const extra = Math.max(0, total - INCLUDED_PRINTS);
    const unitPrice = PAS_PRICES[speed] + extra * PRINT_PRICES[speed];
    if (!Number.isSafeInteger(unitPrice)) return null;
    add("service", "Sesi", service);
    add("speed", "Layanan", speed);
    specifications.photoPrints = rows;
    details.push({ label: "Ukuran", value: description });
    details.push({ label: "Cetakan", value: `${total} lembar (${total - extra} gratis${extra ? ` + ${extra} tambahan` : ""})` });
    return { unitPrice, specifications, session: { copies: total, extra, base: PAS_PRICES[speed], rate: PRINT_PRICES[speed] } };
  }

  if (category === "Cetak Foto") {
    if (service !== "Pas Foto" && service !== "Ukuran R" && service !== "Canvas") return null;
    values.category = category;
    add("service", "Cetak Foto", service);
    let rate: number | undefined;
    if (service === "Pas Foto") {
      if (speed !== "Express" && speed !== "Reguler") return null;
      add("speed", "Layanan", speed);
      rate = PRINT_PRICES[speed];
    }
    if (prints !== undefined) {
      const selection = readPrintRows(sizes, service, prints);
      if (!selection || selection.rows.length < 2 || size !== undefined) return null;
      specifications.photoPrints = selection.rows;
      details.push({ label: "Ukuran", value: selection.description });
      return { unitPrice: rate ?? selection.subtotal, specifications, printCopies: selection.copies };
    }
    const selected = sizes.find((entry) => entry.service === service && entry.name === size);
    if (!selected) return null;
    add("size", "Ukuran", selected.name);
    const unitPrice = rate ?? selected.unitPrice;
    return unitPrice === null ? null : { unitPrice, specifications };
  }
  return null;
}
