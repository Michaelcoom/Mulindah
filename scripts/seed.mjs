import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { createInitialAdmin, getDatabase } from "../src/lib/db.ts";
import { hashPassword } from "../src/lib/password.ts";
import { storedRole } from "../src/lib/roles.ts";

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
  if (await db.value("SELECT 1 FROM users WHERE role = 'admin' AND active = 1 LIMIT 1")) {
    console.log("Akun admin sudah tersedia.");
    return;
  }

  const created = await createInitialAdmin(db, await promptForPassword());
  console.log(created ? "Akun admin dibuat. Nama pengguna: admin" : "Akun admin sudah tersedia.");
}

async function seedDemo(db) {
  const roles = ["designer", "photographer", "kasir", "cetak", "pickup"];
  const username = (role) => role === "photographer" ? "demo-foto" : `demo-${role}`;
  const password = randomBytes(12).toString("base64url");
  const hashes = await Promise.all(roles.map(() => hashPassword(password)));
  const now = Date.now();

  const orders = [
    { name: "Rina (Contoh)", type: "Foto", width: 10, height: 15, qty: 12, status: "foto" },
    { name: "Dian (Contoh)", type: "Baliho", option: "X-banner", width: 60, height: 160, qty: 1, status: "desain" },
    { name: "Bima (Contoh)", type: "Stiker", width: 6, height: 6, qty: 25, status: "desain", invoice: ["dp", 2500, 25000] },
    { name: "Ayu (Contoh)", type: "Albatros", width: 30, height: 40, qty: 2, status: "selesai", invoice: ["dibayar", 20000, 40000] },
  ];

  const createdUsers = await db.transaction(async (tx) => {
    const created = [];
    for (const [index, role] of roles.entries()) {
      const { base, override } = storedRole(role);
      const result = await tx.run(`INSERT INTO users (username, password_hash, role, role_override, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(username) DO NOTHING`, username(role), hashes[index], base, override, now, now);
      if (result.changes) created.push(username(role));
    }
    const findUser = "SELECT id FROM users WHERE username = ? AND COALESCE(role_override, role) = ?";
    const designer = await tx.value(findUser, username("designer"), "designer");
    const photographer = await tx.value(findUser, username("photographer"), "photographer");
    const cashier = await tx.value(findUser, username("kasir"), "kasir");
    if (!designer || !photographer || !cashier) throw new Error("Nama pengguna demo sudah dipakai untuk peran lain.");

    for (const [index, order] of orders.entries()) {
      const number = String(index + 1).padStart(3, "0");
      const jobId = `SK-DEMO-${number}`;
      if (await tx.value("SELECT id FROM jobs WHERE id = ?", jobId)) continue;

      const type = await tx.value("SELECT id FROM product_types WHERE name = ?", order.type);
      if (!type) continue;
      const option = order.option ? await tx.value("SELECT id FROM product_options WHERE product_type_id = ? AND name = ?", type, order.option) : undefined;
      const date = now - index * 3600000;
      const { lastInsertRowid } = await tx.run(`INSERT INTO orders (id, customer_name, phone_number, created_by, created_at, updated_at)
        VALUES ((SELECT id FROM next_order_id), ?, ?, ?, ?, ?)`, order.name, `080000000${number}`, order.status === "foto" ? photographer : designer, date, date);
      const orderId = Number(lastInsertRowid);
      await tx.run(`INSERT INTO jobs (id, order_id, product_type_id, product_option_id, width, height,
        quantity, production_status, designer_username, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        jobId, orderId, type, option ?? null, order.width, order.height, order.qty, order.status,
        username(order.status === "foto" ? "photographer" : "designer"), date, date);

      if (order.invoice) {
        const [status, price, paid] = order.invoice;
        await tx.run(`INSERT INTO invoices (id, order_id, payment_method, payment_status, total_amount,
          paid_amount, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          `NOTA-DEMO-${number}`, orderId, "tunai", status, price * order.qty, paid, cashier, date, date);
        await tx.run("INSERT INTO invoice_items (invoice_id, job_id, order_id, unit_price) VALUES (?, ?, ?, ?)", `NOTA-DEMO-${number}`, jobId, orderId, price);
      }
    }

    return created;
  });

  if (createdUsers.length) console.log(`Akun uji: ${createdUsers.join(", ")}\nSandi untuk akun uji baru: ${password}`);
  console.log("Data contoh siap.");
}

try {
  const db = await getDatabase();
  await seedAdmin(db);
  if (demo) await seedDemo(db);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
