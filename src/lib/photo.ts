import type { CatalogValues, JobSpecifications, PhotoPrint } from "@/lib/catalog";

export const EDIT_PRICES = {
  "Ganti Warna Latar": 5000, Tulisan: 10000, "Ganti Latar": 15000,
  "Gabung (stitch)": 20000, "Jas/Baju": 25000, "Background/Full Latar": 25000, Scan: 5000,
};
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

// An existing line can keep a retired size through an unrelated revision.
export function selectableSizes(sizes: PhotoSize[], previous?: JobSpecifications) {
  return sizes.filter(({ active, service, name }) => {
    if (active) return true;
    const values = previous?.values;
    if (service === "Ukuran R" && name === "4R" && values?.category === "Foto" && Number(values.copies4R) > 1) return true;
    if (values?.service !== service) return false;
    if (values.category === "Cetak Foto") return values.size === name;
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
};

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

  if (category === "Edit" && pricedChoice(EDIT_PRICES, service)) {
    values.category = category;
    add("service", "Edit", service);
    return { unitPrice: EDIT_PRICES[service], specifications };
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
      const unitPrice = SESSION_PRICES[service] + extra * (rate ?? 0);
      if (!Number.isSafeInteger(unitPrice)) return null;
      values.copies4R = String(copies);
      details.push({ label: "Cetakan per sesi", value: extra ? `${copies} lembar 4R (1 gratis + ${extra} tambahan)` : "1 lembar 4R gratis" });
      return { unitPrice, specifications };
    }

    if (service !== "Pas Foto" || (speed !== "Express" && speed !== "Reguler")) return null;
    const smallSizes = sizes.filter((entry) => entry.service === "Pas Foto").map((entry) => entry.name);
    if (!Array.isArray(prints) || !prints.length || prints.length > smallSizes.length) return null;
    const rows: PhotoPrint[] = [];
    let total = 0;
    for (const row of prints) {
      if (!row || !smallSizes.includes(row.size) || rows.some((item) => item.size === row.size) ||
          typeof row.count !== "string" || !/^\d+$/.test(row.count) || Number(row.count) < 1) return null;
      total += Number(row.count);
      rows.push({ size: row.size, count: String(Number(row.count)) });
    }
    const extra = Math.max(0, total - INCLUDED_PRINTS);
    const unitPrice = PAS_PRICES[speed] + extra * PRINT_PRICES[speed];
    if (!Number.isSafeInteger(unitPrice)) return null;
    add("service", "Sesi", service);
    add("speed", "Layanan", speed);
    specifications.photoPrints = rows;
    details.push({ label: "Ukuran", value: rows.map((row) => `${row.size} × ${row.count}`).join(", ") });
    details.push({ label: "Cetakan", value: `${total} lembar (${total - extra} gratis${extra ? ` + ${extra} tambahan` : ""})` });
    return { unitPrice, specifications, session: { copies: total, extra, base: PAS_PRICES[speed], rate: PRINT_PRICES[speed] } };
  }

  if (category === "Cetak Foto") {
    const selected = sizes.find((entry) => entry.service === service && entry.name === size);
    if (!selected) return null;
    values.category = category;
    add("service", "Cetak Foto", selected.service);
    let unitPrice = selected.unitPrice;
    if (selected.service === "Pas Foto") {
      if (speed !== "Express" && speed !== "Reguler") return null;
      add("speed", "Layanan", speed);
      unitPrice = PRINT_PRICES[speed];
    }
    add("size", "Ukuran", selected.name);
    return unitPrice === null ? null : { unitPrice, specifications };
  }
  return null;
}
