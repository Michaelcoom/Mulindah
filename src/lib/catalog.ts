export const PHOTO_KEY = "foto";
export const SASH_KEY = "selempang";
export const SASH_SLOTS = ["A", "B", "C", "D", "E", "F"] as const;
export type SashSlot = (typeof SASH_SLOTS)[number];
export const SASH_HINTS: Record<SashSlot, string> = {
  A: "Nama", B: "Universitas atau logo", C: "Garis 3, polos, atau cumlaude",
  D: "Fakultas atau jurusan", E: "Tahun", F: "Teks tambahan",
};
export const SASH_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type SashImageType = (typeof SASH_IMAGE_TYPES)[number];
export const PRINT_POSITIONS = ["Depan", "Belakang", "Kanan", "Kiri"] as const;
export type PrintPosition = (typeof PRINT_POSITIONS)[number];

type FieldBase = { key: string; label: string; when?: { key: string; value: string | string[] | boolean } };
type Choice = FieldBase & { kind: "choice"; optional?: boolean; limit?: { when: CatalogValues; options: string[] }; options: readonly string[] | { by: string; values: Record<string, readonly string[]> } };
type Check = FieldBase & { kind: "check" };
type Input = FieldBase & { kind: "text" | "integer"; max?: number; required?: boolean };
export type CatalogField = Choice | Check | Input | (FieldBase & { kind: "stampColors" });
export const STAMP_COLORS = ["Biru tua", "Ungu", "Merah", "Hijau", "Hitam", "Kuning", "Orange", "Pink"];
export const STAMP_COLOR_KEYS = ["warna1", "warna2", "warna3"];
type CatalogProduct = { dimensions?: "standard" | "positions"; fields?: readonly CatalogField[] };
export type CatalogValues = Record<string, string | boolean>;
export type PrintSize = { position: PrintPosition; width: string; height: string; unit: string };
export type PhotoPrint = { size: string; count: string };
export type JobSpecifications = {
  values?: CatalogValues;
  piecesPerWidth?: number;
  photoPrints?: PhotoPrint[];
  details?: { label: string; value: string }[];
  sash?: Partial<Record<SashSlot, string>>;
  sizes?: PrintSize[];
};

const choice = (key: string, label: string, ...options: string[]): Choice => ({ key, label, kind: "choice", options });
const input = (key: string, label: string, kind: Input["kind"] = "text"): Input => ({ key, label, kind });
const check = (key: string, label: string): Check => ({ key, label, kind: "check" });
const sides = choice("sisi", "Sisi cetak", "1 Sisi", "2 Sisi");
const ink = choice("warna-cetak", "Warna cetak", "Hitam Putih", "Warna");
const ply = choice("ply", "Jumlah ply", "1 ply", "2 ply");
const art = choice("status-desain", "Status desain", "Desain", "Desain Jadi");
const konter = check("konter", "Konter");
const finishing = input("finishing", "Finishing");
const paperSize = choice("kertas", "Ukuran kertas", "A4", "A5", "A6");
const perforation: CatalogField[] = [
  check("perforasi", "Perforasi"),
  { ...choice("jenis-perforasi", "Jenis perforasi (opsional)", "Perforasi 1", "Perforasi 2"),
    optional: true, when: { key: "perforasi", value: true } },
];
const cover = { key: "sampul", value: ["Softcover", "Hardcover"] };
const spiral = { key: "sampul", value: "Spiral" };
const mika = { key: "sampul", value: "Mika" };
const thicknesses = ["0–2 cm", ...Array.from({ length: 15 }, (_, i) => `${i + 2}–${i + 3} cm`), "Lainnya"];
const sticker = [choice("tipe", "Tipe stiker", "Nomor 1", "Nomor 2"), choice("laminasi", "Laminasi", "Laminasi", "Tidak Laminasi"), art];
const hvs = [sides, ink, paperSize, finishing];
const front = "Selempang Depan";
const satin = "Selempang Samping Satin";
const velvet = "Selempang Samping Bludru";

export function normalizeSashModel(model: string) {
  return model === "Selempang Satin Bludru" ? velvet : model;
}

export function isSideSashModel(model: string | boolean | undefined) {
  return model === satin || model === velvet;
}

const catalog: Record<string, CatalogProduct> = {
  foto: {},
  "bordir-papan-nama": {},
  "kertas-stiker": {},
  "burn-cd": { fields: [choice("paket", "Paket CD", "Set Lengkap", "CD Saja", "Cover+Box")] },
  baliho: { dimensions: "standard", fields: [art, konter] },
  "x-banner": { fields: [choice("bahan", "Bahan", "Albatros", "Baliho"), konter] },
  "roll-banner": { fields: [choice("ukuran", "Ukuran", "60 × 160", "80 × 200"), konter] },
  dtf: { dimensions: "standard" },
  albatros: { dimensions: "standard", fields: [konter] },
  "tali-id": {},
  "id-card": {},
  medali: { fields: [choice("model", "Model", "Strip", "Polos"), choice("bentuk", "Bentuk", "Segilima", "Bulat")] },
  "menu-ap": { fields: [sides] },
  "kartu-nama": { fields: [sides] },
  "papan-nama": { fields: [choice("finishing", "Finishing", "Emas", "Putih", "Biasa"), choice("pengait", "Pengait", "Peniti", "Magnet", "Paku")] },
  pin: { fields: [choice("ukuran", "Ukuran", "Besar", "Kecil")] },
  oracal: { dimensions: "standard", fields: [input("warna", "Warna"), check("rumit", "Rumit"), check("stabilo", "Stabilo")] },
  "one-way": { dimensions: "standard", fields: [choice("lokasi", "Lokasi", "Indoor", "Outdoor"), konter] },
  backlite: { dimensions: "standard" },
  "umbul-umbul": { dimensions: "standard" },
  stiker: { dimensions: "standard", fields: sticker },
  "stiker-a3": { fields: sticker },
  stempel: { fields: [
    choice("bentuk", "Bentuk", "Persegi", "Bulat", "Oval"),
    { key: "kode", label: "Kode stempel", kind: "choice", options: { by: "bentuk", values: {
      Persegi: ["CB3278", "CB2767", "CB5378", "CB5361", "CB2778", "CB3535", "CB2222", "CB5355", "CB1743", "CB1355", "CB2755", "CB3255", "CB1778", "CB2278", "CB78103", "CB1030"],
      Bulat: ["CBQ45", "CBQ42", "CBQ40", "CBQ35", "CBQ23"],
      Oval: ["CBOV45", "CBOV51"],
    } } },
    { key: "warna", label: "Warna", kind: "stampColors" },
  ] },
  sablon: { dimensions: "positions" },
  bendera: { fields: [choice("bahan", "Bahan", "Satin", "Lainnya"), sides, choice("ukuran", "Ukuran", "90 × 60", "120 × 80", "150 × 100"), choice("rumbai", "Tepi", "Rumbai", "Polos")] },
  selempang: { fields: [
    choice("model", "Model selempang", front, satin, velvet),
    { key: "warna", label: "Warna", kind: "choice", options: { by: "model", values: {
      [front]: ["Marun", "Hitam", "Navy"],
      [satin]: ["Hitam", "Merah Bendera", "Merah Maroon", "Pink", "Biru Muda", "Navy", "Benhur", "Kuning Mas", "Hijau", "Putih"],
      [velvet]: ["Hitam", "Hitam renda kll", "Hitam renda silver", "Hitam renda rumbai"],
    } } },
    { key: "hiasan", label: "Hiasan", kind: "choice", options: { by: "model", values: {
      [front]: ["Polos", "Pita"], [satin]: ["Pita", "Renda"], [velvet]: ["Polos", "Renda"],
    } } },
    { ...choice("finishing", "Finishing", "Polos", "Mas", "Silver"), when: { key: "model", value: front } },
    { ...check("batik", "Batik"), when: { key: "model", value: front } },
  ] },
  bordir: { fields: [{ ...input("tusuk", "Jumlah tusuk per unit", "integer"), required: true }] },
  "kalender-meja": { fields: [sides, check("cover", "Cover"), input("lembar", "Jumlah lembar", "integer")] },
  "kalender-dinding-tebal": { fields: [choice("lembar", "Jumlah lembar", "1 Lembar", "2 Lembar")] },
  "kalender-dinding": { fields: [input("lembar", "Jumlah lembar", "integer")] },
  nota: { fields: [ink, ply, choice("ukuran", "Ukuran", "F4/8", "F4/4", "F4/2", "F4/3"), check("perforasi", "Perforasi"), check("nomor", "Penomoran")] },
  "kupon-ap": { fields: [choice("ketebalan", "Ketebalan", "Tebal", "Tipis"), choice("ukuran", "Ukuran", "F4/4", "F4/5"), ...perforation] },
  "kupon-hvs": { fields: [ink, ply, choice("ukuran", "Ukuran", "A4/4", "F4/5", "F4/4"), check("bolak-balik", "Bolak-balik"), ...perforation] },
  "hvs-warna": { fields: hvs },
  mockup: { fields: [choice("dasar", "Bahan dasar", "Sterofoam", "Alvaboard"), choice("lapisan", "Media cetak", "Sticker", "Baliho", "Albatros"), input("ukuran", "Ukuran"), input("bentuk", "Bentuk")] },
  mug: {},
  "hvs-putih": { fields: hvs },
  artpaper: { fields: [choice("gramasi", "Gramasi", "230 gsm", "120 gsm"), sides, choice("status-desain", "Status desain", "Desain", "Desain Jadi", "Konter"), finishing] },
  jilid: { fields: [
    choice("sampul", "Jenis sampul", "Softcover", "Hardcover", "Spiral", "Mika"),
    { ...choice("ukuran", "Ukuran", "A4", "F4", "Lainnya"), when: cover },
    { ...choice("tebal", "Tebal", ...thicknesses), when: cover,
      limit: { when: { sampul: "Softcover", ukuran: "F4" }, options: [thicknesses[0]] } },
    { ...choice("spiral", "Sampul spiral", "1 Sisi", "Full", "Tanpa"), when: spiral },
    { ...input("lembar", "Tebal (maks. 120 lembar)", "integer"), when: spiral, max: 120, required: true },
    { ...choice("mika", "Jenis mika", "4.000", "5.000 (JL5)", "6.000 (JL6)", "7.000",
      "8.000 (JL8)", "9.000", "10.000 (JL10)", "12.000 (JL12)", "15.000"), when: mika },
  ] },
  fotocopy: { fields: [sides] },
  spunbond: { fields: [choice("ukuran", "Ukuran tas", "XS", "S", "M", "L")] },
  sertifikat: { fields: [choice("mesin", "Mesin cetak", "Epson", "Xerox")] },
  "kertas-bc": { fields: [sides, ink, finishing, input("ukuran", "Ukuran")] },
  photopaper: { fields: [choice("kertas", "Jenis kertas", "Glossy A4 230", "Glossy F4 230"), sides, ink, finishing, input("ukuran", "Ukuran")] },
};

export function catalogProduct(key: string | null) {
  return key && Object.hasOwn(catalog, key) ? catalog[key] : undefined;
}

export type CustomField = { id: number; label: string; choices: string[] | null; active: number };
export type ProductRate = { id: number; conditions: CatalogValues; minimum: number; extra: number; unitPrice: number | null };

// Parent selectors with dependent option lists, stock keys and production
// routing need their own configuration when adding choices.
export function editableDropdowns(catalogKey: string | null) {
  const fields = catalogProduct(catalogKey)?.fields ?? [];
  return fields.filter((field): field is Choice & { options: readonly string[] } =>
    field.kind === "choice" && !("by" in field.options) && field.key !== "status-desain"
    && catalogKey !== "roll-banner" && catalogKey !== "x-banner"
    && !fields.some((child) => child.kind === "choice" && "by" in child.options && child.options.by === field.key));
}

export function productConfig(product?: {
  catalogKey: string | null; useDimensions: number; customFields: CustomField[]; choiceAdditions: Record<string, string[]>;
}) {
  if (!product) return undefined;
  const preset = catalogProduct(product.catalogKey);
  const fields: CatalogField[] = (preset?.fields ?? []).map((field) => {
    const extra = product.choiceAdditions[field.key];
    return extra?.length && field.kind === "choice" && !("by" in field.options)
      ? { ...field, options: [...field.options, ...extra] } : field;
  });
  for (const field of product.customFields) {
    if (!field.active) continue;
    const key = `custom-${field.id}`;
    fields.push(field.choices ? choice(key, field.label, ...field.choices) : check(key, field.label));
  }
  return { dimensions: preset ? preset.dimensions : product.useDimensions ? "standard" : undefined, fields };
}

export function minimumQuantity(key: string | null, values: CatalogValues) {
  const size = String(values.ukuran);
  if (key === "nota" && /^F4\/[2348]$/.test(size)) return Number(size.slice(-1));
  if (values.perforasi === true) {
    if (key === "kupon-ap") return size === "F4/4" ? 4 : size === "F4/5" ? 5 : 1;
    if (key === "kupon-hvs" && (size === "A4/4" || size === "F4/5")) return 5;
  }
  return 1;
}

export function fieldVisible(field: CatalogField, values: CatalogValues) {
  if (!field.when) return true;
  const { key, value } = field.when;
  return Array.isArray(value) ? value.includes(String(values[key])) : values[key] === value;
}

export function choiceOptions(field: Choice, values: CatalogValues): readonly string[] {
  if (field.limit && Object.entries(field.limit.when).every(([k, v]) => values[k] === v)) return field.limit.options;
  const options = field.options;
  if ("by" in options) {
    const parent = values[options.by];
    return typeof parent === "string" && Object.hasOwn(options.values, parent) ? options.values[parent] : [];
  }
  return options;
}

export function rateOptions(field: CatalogField): readonly string[] | undefined {
  if (field.kind === "check") return ["true", "false"];
  if (field.kind !== "choice") return undefined;
  return "by" in field.options ? [...new Set(Object.values(field.options.values).flat())] : field.options;
}

// Prices match on the stored text, so the form preview needs the same normalization.
export function normalizeFieldText(catalogKey: string | null, field: CatalogField, value: string) {
  if (catalogKey === "mockup" && field.key === "ukuran" && /^40\s*[x×]\s*60(?:\s*cm)?$/i.test(value)) return "40x60";
  return field.kind === "integer" && /^\d+$/.test(value) ? String(Number(value)) : value;
}

export function skipsDesign(values: CatalogValues) {
  return values["status-desain"] === "Desain Jadi" || values["status-desain"] === "Konter";
}

export function initialProductionStatus(catalogKey: string | null, direct: boolean, specifications: JobSpecifications) {
  if (catalogKey === PHOTO_KEY) return "foto";
  if (specifications.values?.["status-desain"] === "Desain Jadi") return "kasir";
  return direct ? "cetak" : "desain";
}

export function isSashSlot(value: unknown): value is SashSlot {
  return SASH_SLOTS.some((slot) => slot === value);
}

export function isSashImageType(value: unknown): value is SashImageType {
  return SASH_IMAGE_TYPES.some((type) => type === value);
}
