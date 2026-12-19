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

type FieldBase = { key: string; label: string; when?: { key: string; value: string } };
type Choice = FieldBase & { kind: "choice"; options: readonly string[] | { by: string; values: Record<string, readonly string[]> } };
type Check = FieldBase & { kind: "check" };
type Input = FieldBase & { kind: "text" | "integer" };
export type CatalogField = Choice | Check | Input | (FieldBase & { kind: "stampColors" });
export const STAMP_COLORS = ["Biru tua", "Ungu", "Merah", "Hijau", "Hitam", "Kuning", "Orange", "Pink"];
export const STAMP_COLOR_KEYS = ["warna1", "warna2", "warna3"];
type CatalogProduct = { group: string; dimensions?: "standard" | "positions"; fields?: readonly CatalogField[] };
export type CatalogValues = Record<string, string | boolean>;
export type PrintSize = { position: PrintPosition; width: string; height: string; unit: string };
export type PhotoPrint = { size: string; count: string };
export type JobSpecifications = {
  values?: CatalogValues;
  photoPrints?: PhotoPrint[];
  details?: { label: string; value: string }[];
  sash?: Partial<Record<SashSlot, string>>;
  sizes?: PrintSize[];
};

const LARGE = "Baliho, Banner & Media Besar";
const STICKERS = "Stiker & Label";
const PAPER = "Cetak Kertas & Dokumen";
const ID = "Identitas & Aksesori";
const APPAREL = "Sablon, Bordir & Selempang";
const PROMO = "Kalender & Promosi";

const choice = (key: string, label: string, ...options: string[]): Choice => ({ key, label, kind: "choice", options });
const input = (key: string, label: string, kind: Input["kind"] = "text"): Input => ({ key, label, kind });
const check = (key: string, label: string): Check => ({ key, label, kind: "check" });
const sides = choice("sisi", "Sisi cetak", "1 Sisi", "2 Sisi");
const ink = choice("warna-cetak", "Warna cetak", "Hitam Putih", "Warna");
const ply = choice("ply", "Jumlah ply", "1 ply", "2 ply");
const art = choice("status-desain", "Status desain", "Desain", "Desain Jadi");
const finishing = input("finishing", "Finishing");
const paperSize = choice("kertas", "Ukuran kertas", "A4", "A5", "A6");
const perforation = choice("perforasi", "Perforasi", "Perforasi 1", "Perforasi 2");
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
  foto: { group: "Foto" },
  "burn-cd": { group: "Media Digital", fields: [choice("paket", "Paket CD", "Set Lengkap", "CD Saja", "Cover+Box")] },
  baliho: { group: LARGE, dimensions: "standard", fields: [art] },
  "x-banner": { group: LARGE, fields: [choice("bahan", "Bahan", "Albatros", "Baliho")] },
  "roll-banner": { group: LARGE, fields: [choice("ukuran", "Ukuran", "60 × 160", "80 × 200")] },
  dtf: { group: APPAREL, dimensions: "standard" },
  albatros: { group: LARGE, dimensions: "standard", fields: [choice("lebar-bahan", "Lebar bahan", "L60", "L120")] },
  "tali-id": { group: ID },
  "id-card": { group: ID },
  medali: { group: ID, fields: [choice("model", "Model", "Strip", "Polos"), choice("bentuk", "Bentuk", "Segilima", "Bulat")] },
  "menu-ap": { group: PAPER, fields: [sides] },
  "kartu-nama": { group: ID, fields: [sides] },
  "papan-nama": { group: ID, fields: [choice("finishing", "Finishing", "Emas", "Putih", "Biasa"), choice("pengait", "Pengait", "Peniti", "Magnet", "Paku")] },
  pin: { group: ID, fields: [choice("ukuran", "Ukuran", "Besar", "Kecil")] },
  oracal: { group: STICKERS, dimensions: "standard", fields: [input("warna", "Warna"), input("ukuran", "Ukuran")] },
  "one-way": { group: LARGE, dimensions: "standard", fields: [choice("lebar-bahan", "Lebar bahan", "L100", "L150")] },
  backlite: { group: LARGE, dimensions: "standard", fields: [choice("lebar-bahan", "Lebar bahan", "L100", "L200")] },
  "umbul-umbul": { group: LARGE, dimensions: "standard", fields: [choice("lebar-bahan", "Lebar bahan", "L150")] },
  stiker: { group: STICKERS, dimensions: "standard", fields: sticker },
  "stiker-a3": { group: STICKERS, fields: sticker },
  stempel: { group: ID, fields: [
    choice("bentuk", "Bentuk", "Persegi", "Bulat", "Oval"),
    { key: "kode", label: "Kode stempel", kind: "choice", options: { by: "bentuk", values: {
      Persegi: ["CB3278", "CB2767", "CB5378", "CB5361", "CB2778", "CB3535", "CB2222", "CB5355", "CB1743", "CB1355", "CB2755", "CB3255", "CB1778", "CB2278", "CB78103", "CB1030"],
      Bulat: ["CBQ45", "CBQ42", "CBQ40", "CBQ35", "CBQ23"],
      Oval: ["CBOV45", "CBOV51"],
    } } },
    { key: "warna", label: "Warna", kind: "stampColors" },
  ] },
  sablon: { group: APPAREL, dimensions: "positions" },
  bendera: { group: APPAREL, fields: [sides, choice("ukuran", "Ukuran", "90 × 60", "120 × 80", "150 × 100"), choice("rumbai", "Tepi", "Rumbai", "Polos")] },
  selempang: { group: APPAREL, fields: [
    choice("model", "Model selempang", front, satin, velvet),
    { key: "warna", label: "Warna atau renda", kind: "choice", options: { by: "model", values: {
      [front]: ["Marun", "Hitam", "Navy"],
      [satin]: ["Hitam pita", "Merah Bendera", "Merah Maroon", "Pink", "Biru Muda", "Navy", "Benhur", "Kuning Mas", "Hijau", "Putih", "Hitam renda"],
      [velvet]: ["Hitam renda kll", "Hitam renda silver", "Hitam renda rumbai"],
    } } },
    { ...choice("finishing", "Finishing", "Polos", "Mas", "Silver"), when: { key: "model", value: front } },
    { ...check("batik", "Batik"), when: { key: "model", value: front } },
  ] },
  bordir: { group: APPAREL, fields: [input("tusuk", "Jumlah tusuk", "integer")] },
  "kalender-meja": { group: PROMO, fields: [sides, check("cover", "Cover"), input("lembar", "Jumlah lembar", "integer")] },
  "kalender-dinding-tebal": { group: PROMO, fields: [choice("lembar", "Jumlah lembar", "1 Lembar", "2 Lembar")] },
  "kalender-dinding": { group: PROMO, fields: [input("lembar", "Jumlah lembar", "integer")] },
  nota: { group: PAPER, fields: [ink, ply, choice("ukuran", "Ukuran", "F4/8", "F4/4", "F4/2", "F4/3"), check("perforasi", "Perforasi"), check("nomor", "Penomoran")] },
  "kupon-ap": { group: PROMO, fields: [choice("ketebalan", "Ketebalan", "Tebal", "Tipis"), choice("ukuran", "Ukuran", "F4/4", "F4/5"), perforation] },
  "kupon-hvs": { group: PROMO, fields: [ink, ply, choice("ukuran", "Ukuran", "F4/4", "F4/5"), perforation] },
  "hvs-warna": { group: PAPER, fields: hvs },
  mockup: { group: PROMO, fields: [choice("dasar", "Bahan dasar", "Sterofoam", "Alvaboard"), choice("lapisan", "Media cetak", "Sticker", "Baliho", "Albatros"), input("ukuran", "Ukuran"), input("bentuk", "Bentuk")] },
  mug: { group: PROMO },
  "hvs-putih": { group: PAPER, fields: hvs },
  artpaper: { group: PAPER, fields: [choice("gramasi", "Gramasi", "230 gsm", "120 gsm"), sides, choice("status-desain", "Status desain", "Desain", "Desain Jadi", "Konter"), finishing] },
  jilid: { group: PAPER, fields: [choice("sampul", "Jenis sampul", "Softcover", "Hardcover"), input("ukuran", "Ukuran"), input("tebal", "Tebal")] },
  fotocopy: { group: PAPER, fields: [sides] },
  spunbond: { group: APPAREL, fields: [choice("ukuran", "Ukuran tas", "XS", "S", "M", "L")] },
  sertifikat: { group: PAPER, fields: [choice("mesin", "Mesin cetak", "Epson", "Xerox")] },
  "kertas-bc": { group: PAPER, fields: [sides, ink, finishing, input("ukuran", "Ukuran")] },
  photopaper: { group: PAPER, fields: [choice("kertas", "Jenis kertas", "Glossy A4 230", "Glossy F4 230"), sides, ink, finishing, input("ukuran", "Ukuran")] },
};

export function catalogProduct(key: string | null) {
  return key && Object.hasOwn(catalog, key) ? catalog[key] : undefined;
}

export function fieldVisible(field: CatalogField, values: CatalogValues) {
  return !field.when || values[field.when.key] === field.when.value;
}

export function choiceOptions(field: Choice, values: CatalogValues): readonly string[] {
  const options = field.options;
  if ("by" in options) {
    const parent = values[options.by];
    return typeof parent === "string" && Object.hasOwn(options.values, parent) ? options.values[parent] : [];
  }
  return options;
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
