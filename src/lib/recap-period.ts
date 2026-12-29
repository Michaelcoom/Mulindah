export const RECAP_PERIODS = { hari: "Hari", minggu: "Minggu", bulan: "Bulan", tahun: "Tahun" } as const;
type Period = keyof typeof RECAP_PERIODS;
export type RecapParams = Record<string, string | string[] | undefined>;

export const DAY_MS = 24 * 60 * 60 * 1000;
// Recap boundaries follow the shop's UTC+8 clock, like the other screens.
export const SHOP_OFFSET_MS = 8 * 60 * 60 * 1000;
const days = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const months = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });
const monthNames = new Intl.DateTimeFormat("id-ID", { month: "long", timeZone: "UTC" });

export const MONTH_LABELS = Array.from({ length: 12 }, (_, index) =>
  monthNames.format(Date.UTC(2000, index, 1)));

function dateKey(date: number | Date) {
  return new Date(date).toISOString().split("T")[0];
}

export function readDate(value: string | string[] | undefined) {
  if (typeof value !== "string" || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = Date.parse(value);
  return Number.isFinite(date) && dateKey(date) === value ? date : undefined;
}

function startOfPeriod(period: Period, anchor: number) {
  const date = new Date(anchor);
  if (period === "minggu") date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  if (period === "bulan") date.setUTCDate(1);
  if (period === "tahun") date.setUTCMonth(0, 1);
  return date;
}

export function recapPeriod(params: RecapParams) {
  const period = typeof params.periode === "string" && Object.hasOwn(RECAP_PERIODS, params.periode)
    ? params.periode as Period : "hari";
  const yearInput = typeof params.tahun === "string" && /^\d{1,4}$/.test(params.tahun) ? params.tahun.padStart(4, "0") : undefined;
  const monthInput = period === "bulan" && typeof params.bulan === "string" ? params.bulan : "01";
  const selected = readDate(params.tanggal) ?? readDate(yearInput && `${yearInput}-${monthInput}-01`)
    ?? Date.parse(dateKey(Date.now() + SHOP_OFFSET_MS));
  const first = startOfPeriod(period, selected);
  const next = new Date(first);
  if (period === "tahun") next.setUTCFullYear(first.getUTCFullYear() + 1);
  else if (period === "bulan") next.setUTCMonth(first.getUTCMonth() + 1);
  else next.setUTCDate(first.getUTCDate() + (period === "minggu" ? 7 : 1));

  const label = period === "tahun" ? String(first.getUTCFullYear()) : period === "bulan" ? months.format(first)
    : period === "minggu" ? days.formatRange(first, next.valueOf() - DAY_MS) : days.format(first);
  const previousDate = dateKey(startOfPeriod(period, first.valueOf() - DAY_MS));
  const nextDate = dateKey(next);

  return {
    period, label, date: dateKey(selected), year: new Date(selected).getUTCFullYear(), month: dateKey(selected).slice(5, 7),
    start: first.valueOf() - SHOP_OFFSET_MS, end: next.valueOf() - SHOP_OFFSET_MS,
    previous: readDate(previousDate) === undefined ? null : previousDate,
    next: readDate(nextDate) === undefined ? null : nextDate,
  };
}

export function recapLink(period: Period, date: string, page = 1, hidden = false) {
  const params = new URLSearchParams({ periode: period, tanggal: date });
  if (hidden) params.set("tersembunyi", "1");
  if (page > 1) params.set("halaman", String(page));
  return `/rekap?${params}`;
}
