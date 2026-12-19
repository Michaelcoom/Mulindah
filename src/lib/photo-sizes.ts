import "server-only";

import { getDatabase, type DatabaseQueries } from "@/lib/db";
import { formText, readRupiah } from "@/lib/form-values";
import { SIZE_SERVICES, type PhotoSize, type SizeService } from "@/lib/photo";

export async function readPhotoSizes(transaction?: DatabaseQueries) {
  const db = transaction ?? await getDatabase();
  return db.all<PhotoSize>(`SELECT id, service, name, unit_price AS unitPrice, active FROM photo_sizes
    ORDER BY service, CAST(name AS INTEGER), name`);
}

export async function savePhotoSize(service: SizeService, id: number | null, form: FormData) {
  if (!SIZE_SERVICES.includes(service)) return { error: "Jenis cetak tidak tersedia." };
  const price = service === "Pas Foto" ? null : readRupiah(form.get("unitPrice"));
  if (service !== "Pas Foto" && price === null) return { error: "Isi harga per lembar dalam rupiah bulat." };
  const db = await getDatabase();
  if (id !== null) {
    const result = await db.run("UPDATE photo_sizes SET unit_price = ?, active = ? WHERE id = ? AND service = ?",
      price, Number(form.has("active")), id, service);
    return result.changes ? { message: "Ukuran disimpan." } : { error: "Ukuran tidak ditemukan." };
  }

  const name = formText(form.get("name")).replace(/\s+/g, " ")
    .replace(/^(\d+)\s*r\s*(s?)$/i, (_, number, suffix) => number + "R" + suffix.toUpperCase())
    .replace(/(\d)\s*[xX×]\s*(?=\d)/g, "$1x");
  if (!name || name.length > 40) return { error: "Isi nama ukuran, maksimal 40 karakter." };
  const result = await db.run(`INSERT INTO photo_sizes (service, name, unit_price) VALUES (?, ?, ?)
    ON CONFLICT(service, name) DO NOTHING`, service, name, price);
  return result.changes ? { message: `Ukuran ${name} ditambahkan.` } : { error: "Ukuran ini sudah ada. Periksa daftar ukuran di bawah." };
}
