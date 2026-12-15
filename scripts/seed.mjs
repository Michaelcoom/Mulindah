import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { getDatabase } from "../src/lib/db.ts";
import { hashPassword, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "../src/lib/password.ts";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const demo = process.argv.slice(2).includes("--demo");

async function promptForPassword() {
  if (process.env.SHOP_ADMIN_PASSWORD) return process.env.SHOP_ADMIN_PASSWORD;
  if (!process.stdin.isTTY) throw new Error("Jalankan seed di terminal atau isi SHOP_ADMIN_PASSWORD.");

  const output = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
  const input = createInterface({ input: process.stdin, output, terminal: true });
  try {
    process.stdout.write("Sandi baru untuk admin (8–128 karakter): ");
    return await input.question("");
  } finally {
    input.close();
    process.stdout.write("\n");
  }
}

async function seedAdmin(db) {
  if (db.prepare("SELECT id FROM users WHERE role = 'admin' AND active = 1").get()) {
    console.log("Akun admin sudah tersedia.");
    return;
  }

  const password = await promptForPassword();
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH || !password.trim()) {
    throw new Error("Gunakan sandi sepanjang 8–128 karakter.");
  }

  const hash = await hashPassword(password);
  const now = Date.now();
  db.prepare("INSERT INTO users (username, password_hash, role, created_at, updated_at) VALUES (?, ?, 'admin', ?, ?)")
    .run("admin", hash, now, now);
  console.log("Akun admin dibuat. Nama pengguna: admin");
}

async function seedDemo(db) {
  const roles = ["designer", "kasir", "cetak"];
  const username = (role) => `demo-${role}`;
  const password = randomBytes(12).toString("base64url");
  const hashes = await Promise.all(roles.map(() => hashPassword(password)));
  const now = Date.now();

  const addUser = db.prepare(`INSERT INTO users (username, password_hash, role, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT(username) DO NOTHING`);
  const findUser = db.prepare("SELECT id FROM users WHERE username = ? AND role = ?");
  const findType = db.prepare("SELECT id FROM product_types WHERE name = ?");
  const findOption = db.prepare("SELECT id FROM product_options WHERE product_type_id = ? AND name = ?");
  const findJob = db.prepare("SELECT id FROM jobs WHERE id = ?");
  const addOrder = db.prepare(`INSERT INTO orders (customer_name, phone_number, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)`);
  const addJob = db.prepare(`INSERT INTO jobs (id, order_id, product_type_id, product_option_id, width, height,
    quantity, production_status, designer_username, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const addInvoice = db.prepare(`INSERT INTO invoices (id, order_id, payment_method, payment_status, total_amount,
    paid_amount, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const addItem = db.prepare("INSERT INTO invoice_items (job_id, order_id, unit_price) VALUES (?, ?, ?)");

  const orders = [
    { name: "Rina (Contoh)", type: "Foto", width: 10, height: 15, qty: 12, status: "cetak" },
    { name: "Dian (Contoh)", type: "Baliho", option: "X-banner", width: 60, height: 160, qty: 1, status: "desain" },
    { name: "Bima (Contoh)", type: "Stiker", width: 6, height: 6, qty: 25, status: "desain", invoice: ["dp", 2500, 25000] },
    { name: "Ayu (Contoh)", type: "Albatros", width: 30, height: 40, qty: 2, status: "selesai", invoice: ["dibayar", 20000, 40000] },
  ];

  const createdUsers = db.transaction(() => {
    const created = roles.filter((role, index) => addUser.run(username(role), hashes[index], role, now, now).changes);
    const designer = findUser.get(username("designer"), "designer");
    const cashier = findUser.get(username("kasir"), "kasir");
    if (!designer || !cashier) throw new Error("Nama pengguna demo sudah dipakai untuk peran lain.");

    for (const [index, order] of orders.entries()) {
      const number = String(index + 1).padStart(3, "0");
      const jobId = `SK-DEMO-${number}`;
      if (findJob.get(jobId)) continue;

      const type = findType.get(order.type);
      if (!type) continue;
      const option = order.option ? findOption.get(type.id, order.option) : undefined;
      const date = now - index * 3600000;
      const { lastInsertRowid: orderId } = addOrder.run(order.name, `080000000${number}`, designer.id, date, date);
      addJob.run(jobId, orderId, type.id, option?.id ?? null, order.width, order.height, order.qty, order.status,
        username("designer"), date, date);

      if (order.invoice) {
        const [status, price, paid] = order.invoice;
        addInvoice.run(`NOTA-DEMO-${number}`, orderId, "tunai", status, price * order.qty, paid, cashier.id, date, date);
        addItem.run(jobId, orderId, price);
      }
    }

    return created.map(username);
  }).immediate();

  if (createdUsers.length) console.log(`Akun uji: ${createdUsers.join(", ")}\nSandi untuk akun uji baru: ${password}`);
  console.log("Data contoh siap.");
}

try {
  const db = getDatabase();
  await seedAdmin(db);
  if (demo) await seedDemo(db);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
