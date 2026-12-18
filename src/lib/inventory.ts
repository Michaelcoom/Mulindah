import "server-only";

import type { SessionUser } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { formText, optionalUnitPrice } from "@/lib/form-values";
import { formatStock, parseStock, stockVariants, type MovementKind } from "@/lib/stock-values";

export type StockItem = {
  id: number;
  productId: number;
  variant: string;
  perUnit: number;
  unitPrice?: number | null;
  name: string;
  category: string;
  unit: string;
  minimum: number;
  balance: number;
  active: number;
  revision: number;
};

type Movement = {
  id: number;
  itemId: number;
  name: string;
  unit: string;
  kind: MovementKind;
  delta: number;
  balance: number;
  sheetId: string | null;
  note: string;
  actor: string;
  createdAt: number;
};

export async function readStock() {
  return (await getDatabase()).all<StockItem>(
    `SELECT l.*, i.unit_price AS unitPrice FROM stock_levels l JOIN stock_items i ON i.id = l.id
     ORDER BY l.balance < 0 DESC, l.active DESC, l.balance = 0 DESC, l.balance <= l.minimum DESC, l.name`);
}

export async function readMovements(itemId: number | null, page: number) {
  const size = 30;
  const entries = await (await getDatabase()).all<Movement>(
    `SELECT m.id, m.item_id AS itemId, i.name, i.unit, m.kind, m.delta, m.balance,
      m.sheet_id AS sheetId, m.note, u.username AS actor, m.created_at AS createdAt
    FROM stock_movements m JOIN stock_levels i ON i.id = m.item_id JOIN users u ON u.id = m.actor_id
    ${itemId === null ? "" : "WHERE m.item_id = ?"} ORDER BY m.id DESC LIMIT ? OFFSET ?`,
    ...(itemId === null ? [] : [itemId]), size + 1, (page - 1) * size);
  return { entries: entries.slice(0, size), hasNext: entries.length > size };
}

const invalidAmount = { error: "Isi jumlah dalam bilangan bulat 0–999999999 tanpa pemisah ribuan." };

export async function changeStock(user: SessionUser, form: FormData): Promise<{ error: string } | { message: string }> {
  if (user.role !== "admin") return { error: "Hanya admin yang dapat mengelola stok." };
  const field = (key: string) => formText(form.get(key));
  const action = field("action");
  const price = optionalUnitPrice(form);
  if ("error" in price) return price;
  const now = Date.now();
  return (await getDatabase()).transaction(async (tx) => {
    const perUnit = parseStock(field("perUnit"));
    const minimum = parseStock(field("minimum"));
    if (action === "create" || action === "edit") {
      if (!perUnit || perUnit > 999999) return { error: "Isi pengurangan per unit dengan bilangan bulat 1–999999." };
      if (minimum === null) return invalidAmount;
    }
    if (action === "create") {
      const productId = parseStock(field("productId"));
      const variant = field("variant");
      const product = productId && await tx.get<{ name: string; catalogKey: string | null }>(
        "SELECT name, catalog_key AS catalogKey FROM product_types WHERE active = 1 AND id = ?", productId);
      if (!product || (variant && !stockVariants(product.catalogKey).includes(variant))) {
        return { error: "Pilih produk dan varian yang tersedia di katalog." };
      }
      const initial = parseStock(field("initial"));
      if (initial === null) return invalidAmount;
      const inserted = await tx.run(`INSERT INTO stock_items (product_type_id, variant, per_unit, minimum, unit_price) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(product_type_id, variant) DO NOTHING`, productId, variant, perUnit, minimum, price.price);
      if (!inserted.changes) return { error: "Stok produk ini sudah terdaftar. Periksa juga produk nonaktif." };
      await tx.run(`INSERT INTO stock_movements (item_id, actor_id, kind, delta, balance, created_at)
        VALUES (?, ?, 'awal', ?, ?, ?)`, Number(inserted.lastInsertRowid), user.id, initial, initial, now);
      return { message: `${product.name}${variant && " · " + variant} ditambahkan dengan stok ${formatStock(initial)}.` };
    }

    const id = Number(field("id"));
    if (!Number.isSafeInteger(id) || id <= 0) return { error: "Pilih produk yang tersedia." };
    const item = await tx.get<StockItem>("SELECT * FROM stock_levels WHERE id = ?", id);
    if (!item || Number(field("revision")) !== item.revision) {
      return { error: "Data produk sudah berubah. Tutup formulir dan periksa stok terbaru." };
    }
    if (action === "edit") {
      const active = field("active") === "1";
      if (!active && item.balance) return { error: "Saldo harus nol sebelum produk dinonaktifkan." };
      await tx.run(`UPDATE stock_items SET per_unit = ?, minimum = ?, active = ?, revision = revision + 1,
        unit_price = CASE WHEN ? THEN ? ELSE unit_price END WHERE id = ?`,
        perUnit, minimum, Number(active), Number(form.has("unitPrice")), price.price, id);
      return { message: `${item.name} diperbarui.` };
    }

    if (!item.active || (action !== "masuk" && action !== "opname")) {
      return { error: "Pilih produk aktif dan jenis transaksi yang tersedia." };
    }
    const amount = parseStock(field("amount"));
    const note = field("note");
    if (amount === null) return invalidAmount;
    if (action === "masuk" && amount === 0) return { error: "Jumlah harus lebih dari nol." };
    if (note.length > 300 || (action === "opname" && !note)) {
      return { error: "Isi catatan maksimal 300 karakter. Alasan wajib diisi saat mengganti stok." };
    }
    const delta = action === "opname" ? amount - item.balance : amount;
    const balance = item.balance + delta;
    if (!Number.isSafeInteger(delta) || balance > 999999999) return invalidAmount;
    await tx.batch([
      { sql: "UPDATE stock_items SET revision = revision + 1 WHERE id = ?", args: [id] },
      { sql: `INSERT INTO stock_movements (item_id, actor_id, kind, delta, balance, note, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`, args: [id, user.id, action, delta, balance, note, now] },
    ]);
    const confirmation = action === "opname" ? "Stok berhasil diganti." : "Stok masuk dicatat.";
    return { message: `${confirmation} Stok ${item.name} sekarang ${formatStock(balance)}.` };
  });
}
