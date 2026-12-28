import "server-only";

import { getDatabase } from "@/lib/db";
import type { PriceList } from "@/lib/item-price";
import type { ProductType } from "@/lib/orders";

// Attach the rates used by the live price on the SK form. The nota still reads
// the saved SK through job_price_parts, so a submitted form cannot set a price.
export async function withPriceLists(products: ProductType[]): Promise<ProductType[]> {
  const db = await getDatabase();
  const [types, options, stock, rates, printRates] = await Promise.all([
    db.all<{ id: number; price: number | null }>("SELECT id, unit_price AS price FROM product_types"),
    db.all<{ productId: number; id: number; price: number }>(
      "SELECT product_type_id AS productId, id, unit_price AS price FROM product_options WHERE unit_price IS NOT NULL"),
    db.all<{ productId: number; variant: string; price: number }>(
      "SELECT product_type_id AS productId, variant, unit_price AS price FROM stock_items WHERE active = 1 AND unit_price IS NOT NULL"),
    db.all<{ productId: number; id: number; conditions: string; minimum: number; extra: number; price: number }>(
      `SELECT product_type_id AS productId, id, conditions, min_quantity AS minimum, extra, unit_price AS price
       FROM product_rates WHERE unit_price IS NOT NULL`),
    db.all<{ productId: number; code: string; price: number | null }>(
      "SELECT product_type_id AS productId, code, unit_price AS price FROM print_rates"),
  ]);
  const base = new Map(types.map((type) => [type.id, type.price]));
  return products.map((product) => {
    const own = <T extends { productId: number }>(rows: T[]) => rows.filter((row) => row.productId === product.id);
    const prices: PriceList = {
      base: base.get(product.id) ?? null,
      options: Object.fromEntries(own(options).map((row) => [row.id, row.price])),
      stock: Object.fromEntries(own(stock).map((row) => [row.variant, row.price])),
      rules: own(rates).map(({ id, conditions, minimum, extra, price }) => ({ id, conditions: JSON.parse(conditions), minimum, extra, price })),
      formula: Object.fromEntries(own(printRates).map((row) => [row.code, row.price])),
    };
    return { ...product, prices };
  });
}
