import type { CatalogValues, JobSpecifications, PhotoPrint } from "@/lib/catalog";

export const EDIT_PRICES = {
  "Ganti Warna Latar": 5000, Tulisan: 10000, "Ganti Latar": 15000,
  "Gabung (stitch)": 20000, "Jas/Baju": 25000, "Background/Full Latar": 25000,
};
export const SESSION_PRICES = { "Foto Gaya": 50000, "Foto Group": 100000 };
export const PAS_PRICES = { Express: 45000, Reguler: 30000 };
export const PRINT_PRICES = { Express: 4000, Reguler: 3000 };
export const SMALL_SIZES = ["2x2", "2x3", "3x4", "5x5", "4x6", "6x9 (2R)"];
export const R_PRICES = {
  "3R": 3500, "4R": 4000, "10R": 17000, "10RS": 20000, "12R": 70000,
  "16R": 125000, "16RS": 150000, "20R": 175000, "24R": 250000, "24RS": 300000,
};
export const CANVAS_PRICES = { "16R": 250000, "20R": 300000, "24R": 500000 };
export const INCLUDED_PRINTS = 2;

function pricedChoice<T extends Record<string, number>>(prices: T, choice: unknown): choice is keyof T & string {
  return typeof choice === "string" && Object.hasOwn(prices, choice);
}

type PhotoQuote = {
  unitPrice: number;
  specifications: JobSpecifications;
  session?: { copies: number; extra: number; base: number; rate: number };
};

// Only the selected branch is saved. Prices and receipt details are always derived from the choices.
export function quotePhoto(input: Record<string, unknown>, prints?: unknown): PhotoQuote | null {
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
      return { unitPrice: SESSION_PRICES[service], specifications };
    }

    if (service !== "Pas Foto" || (speed !== "Express" && speed !== "Reguler")) return null;
    if (!Array.isArray(prints) || !prints.length || prints.length > SMALL_SIZES.length) return null;
    const rows: PhotoPrint[] = [];
    let total = 0;
    for (const row of prints) {
      if (!row || !SMALL_SIZES.includes(row.size) || rows.some((item) => item.size === row.size) ||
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
    values.category = category;
    if (service === "Pas Foto" && typeof size === "string" && SMALL_SIZES.includes(size) &&
        (speed === "Express" || speed === "Reguler")) {
      add("service", "Cetak Foto", service);
      add("speed", "Layanan", speed);
      add("size", "Ukuran", size);
      return { unitPrice: PRINT_PRICES[speed], specifications };
    }
    const prices: Record<string, number> | null = service === "Canvas" ? CANVAS_PRICES : service === "Ukuran R" ? R_PRICES : null;
    if (prices && typeof service === "string" && pricedChoice(prices, size)) {
      add("service", "Cetak Foto", service);
      add("size", "Ukuran", size);
      return { unitPrice: prices[size], specifications };
    }
  }
  return null;
}
