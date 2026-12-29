import type { CatalogValues } from "./catalog";

type Size = { width: number; height: number; unit: string };
type Rates = Record<string, number | null>;

// Keep exact metric boundaries (e.g. 1.1 m) on the lower tier even when
// converting decimal metres introduces a small floating-point error.
function centimetres(value: number, unit: string) {
  const scale = { mm: 0.1, cm: 1, m: 100 }[unit.trim().toLowerCase()];
  if (!scale || !Number.isFinite(value) || value <= 0) return null;
  return Number((value * scale).toPrecision(15));
}

export function printLayout(key: string | null, size: Size) {
  let width = centimetres(size.width, size.unit);
  let length = centimetres(size.height, size.unit);
  if (!width || !length) return null;
  // These always run their shorter side across the roll, whichever way the size was entered.
  if ((key === "baliho" || key === "one-way" || key === "backlite") && width > length) [width, length] = [length, width];
  if (key === "dtf") return { length, roll: null, across: 1 };
  if (key === "umbul-umbul") {
    const across = Math.floor(150 / width);
    return across >= 1 ? { length, roll: 150, across } : null;
  }
  const widths = key === "baliho" ? [100, 150, 200, 300]
    : key === "one-way" ? [100, 150]
    : key === "backlite" ? [100, 200]
    : key === "albatros" ? [60, 120] : [];
  const roll = widths.find((cm) => cm >= width);
  return roll ? { length: Math.ceil(length / 10) * 10, roll, across: 1 } : null;
}

export function printPrice(key: string | null, size: Size & { quantity: number }, values: CatalogValues, rates: Rates) {
  function amount(code: string, multiplier: number) {
    const rate = rates[code];
    if (rate == null || !Number.isFinite(multiplier) || multiplier <= 0) return null;
    const total = Math.round(rate * multiplier);
    return Number.isSafeInteger(total) ? total : null;
  }
  if (key === "bordir") {
    const tier = size.quantity >= 50 ? "50" : size.quantity >= 10 ? "10" : "1";
    return amount(tier, Number(values.tusuk));
  }
  if (key === "oracal") {
    const width = centimetres(size.width, size.unit);
    const length = centimetres(size.height, size.unit);
    if (!width || !length) return null;
    const area = Number((width * length).toPrecision(15));
    const tier = [5000, 2000, 500, 200, 0].find((minimum) => area >= minimum);
    // Rumit and Stabilo each add 65% of the base price, so both together add 130%.
    const percent = 100 + (values.rumit === true ? 65 : 0) + (values.stabilo === true ? 65 : 0);
    return amount(`${tier}-${size.quantity > 5 && tier !== 5000 ? 6 : 1}`, area * percent / 100);
  }
  const layout = printLayout(key, size);
  if (!layout) return null;
  const { length, roll } = layout;
  const group = values.konter === true ? "Konter" : "Umum";
  switch (key) {
    case "baliho": return roll && amount(group, roll * length / 10000);
    case "one-way": return amount(`${group}-${values.lokasi}-L${roll}`, length / 100);
    case "albatros": return amount(`${group}-L${roll}`, length / 100);
    case "backlite": return amount(`L${roll}`, length / 100);
    case "umbul-umbul": return amount("L150", length / 100);
    case "dtf": return length < 50 ? null : length === 50 ? amount("minimum", 1) : amount("meter", length / 100);
    default: return null;
  }
}
