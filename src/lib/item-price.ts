import { choiceOptions, fieldVisible, minimumQuantity, normalizeFieldText, productConfig, STAMP_COLOR_KEYS, type CatalogValues } from "@/lib/catalog";
import { lineTotal } from "@/lib/order-values";
import type { ProductType } from "@/lib/orders";
import { invoiceQuantity } from "@/lib/photo";
import { printLayout, printPrice } from "@/lib/print-pricing";
import { variantField } from "@/lib/stock-values";

type PriceRule = { id: number; conditions: CatalogValues; minimum: number; extra: number; price: number };
export type PriceList = {
  base: number | null;
  options: Record<number, number>;
  stock: Record<string, number>;
  rules: PriceRule[];
  formula: Record<string, number | null>;
};

type ItemInput = { optionId: string; width: string; height: string; unit: string; quantity: string; values: CatalogValues };

// Match the defaults that readJobSpecifications saves for untouched fields.
function savedValues(product: ProductType, input: CatalogValues) {
  const values: CatalogValues = {};
  for (const field of productConfig(product)?.fields ?? []) {
    if (field.kind === "stampColors" || !fieldVisible(field, values)) continue;
    const value = input[field.key];
    if (field.kind === "check") values[field.key] = value === true;
    else if (field.kind === "choice") {
      const options = choiceOptions(field, values);
      const selected = value || (!field.optional && options.length === 1 ? options[0] : "");
      if (typeof selected === "string" && options.includes(selected)) values[field.key] = selected;
    } else if (typeof value === "string" && value.trim()) {
      values[field.key] = normalizeFieldText(product.catalogKey, field, value.trim());
    }
  }
  return values;
}

// Name the inputs still needed, so a complete form without a price means no rate is set.
export function missingInputs(product: ProductType, input: ItemInput) {
  const config = productConfig(product);
  const values = savedValues(product, input.values);
  const missing: string[] = [];
  for (const field of config?.fields ?? []) {
    if (!fieldVisible(field, values)) continue;
    if (field.kind === "stampColors") {
      if (STAMP_COLOR_KEYS.some((key, index) => (index === 0 || key in input.values) && !input.values[key])) missing.push(field.label);
    } else if (values[field.key] === undefined) {
      const required = field.kind === "choice" ? !field.optional && choiceOptions(field, values).length > 0
        : field.kind !== "check" && field.required;
      // An optional text such as Jumlah lembar can still decide the price.
      const priced = product.prices?.rules.some((rule) => !rule.extra && field.key in rule.conditions &&
        Object.entries(rule.conditions).every(([key, value]) => key === field.key || values[key] === value));
      if (required || priced) missing.push(field.label);
    }
  }
  if (config?.dimensions === "standard" && !(Number(input.width) > 0 && Number(input.height) > 0 && input.unit.trim())) missing.push("Ukuran");
  if (!/^\d+$/.test(input.quantity) || Number(input.quantity) < minimumQuantity(product.catalogKey, values)) missing.push("Jumlah");
  return missing;
}

// Same precedence as the job_price_parts view. Keep both in step.
export function quoteItem(product: ProductType, input: ItemInput) {
  const { prices, catalogKey } = product;
  const quantity = /^\d+$/.test(input.quantity) ? Number(input.quantity) : 0;
  if (!prices || !Number.isSafeInteger(quantity) || quantity < 1) return null;
  const values = savedValues(product, input.values);
  const matching = prices.rules.filter((rule) => rule.minimum <= quantity &&
    Object.entries(rule.conditions).every(([key, value]) => values[key] === value));
  const [fixed] = matching.filter((rule) => !rule.extra).sort((a, b) =>
    Object.keys(b.conditions).length - Object.keys(a.conditions).length || b.minimum - a.minimum || b.id - a.id);
  const extras = new Map<string, PriceRule>();
  for (const rule of matching) {
    if (!rule.extra) continue;
    const key = JSON.stringify(rule.conditions);
    if (rule.minimum > (extras.get(key)?.minimum ?? 0)) extras.set(key, rule);
  }

  const field = variantField(catalogKey);
  const variant = field && String(values[field] ?? "");
  const size = { width: Number(input.width), height: Number(input.height), unit: input.unit, quantity };
  const base = (variant ? prices.stock[variant] : undefined) ?? prices.options[Number(input.optionId)] ?? fixed?.price
    ?? prices.stock[""] ?? prices.base ?? printPrice(catalogKey, size, values, prices.formula);
  if (base === null) return null;
  const unitPrice = [...extras.values()].reduce((sum, rule) => sum + rule.price, base);
  const piecesPerWidth = catalogKey === "umbul-umbul" ? printLayout(catalogKey, size)?.across : undefined;
  const units = invoiceQuantity({ specifications: { piecesPerWidth }, quantity });
  const total = lineTotal(unitPrice, units);
  return Number.isSafeInteger(total) ? { unitPrice, units, total, perWidth: Boolean(piecesPerWidth) } : null;
}
