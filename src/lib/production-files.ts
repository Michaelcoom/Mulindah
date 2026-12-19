import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { createWriteStream, renameSync } from "node:fs";
import { mkdir, open, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { BlobNotFoundError, del, head, issueSignedToken, presignUrl } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { getDatabase, type DatabaseQueries } from "@/lib/db";
import { readProductionJob, uploadRestriction } from "@/lib/production";
import { JOB_FILE_CONTENT_TYPE, MAX_JOB_FILE_BYTES } from "@/lib/upload-limit";
import { isSashImageType, isSashSlot, PHOTO_KEY, SASH_KEY, type SashImageType, type SashSlot } from "@/lib/catalog";

type StoredLocation = { storageName: string; name: string };
type Upload = { key: string; name: string; replaces: number | null; size: number | null; slot?: SashSlot; mediaType?: SashImageType };
type SizedUpload = Upload & { size: number };
export type UploadPreparation = { mode: "local" } | { id: number } |
  { mode: "blob"; uploaded: true } | { mode: "blob"; uploaded: false; pathname: string; token: string };

export class FileRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function validateJobId(jobId: string) {
  if (!/^SK-[A-Z0-9-]{1,61}$/.test(jobId)) throw new FileRequestError("Surat kerja tidak ditemukan.", 404);
}

function jobDirectory(jobId: string) {
  validateJobId(jobId);
  return join(resolve(/* turbopackIgnore: true */ process.env.SHOP_UPLOAD_DIR || "uploads"), jobId);
}

function storagePath(jobId: string, storageName: string) {
  if (!/^[a-f0-9]{32}$/.test(storageName)) throw new FileRequestError("File tidak ditemukan.", 404);
  return join(jobDirectory(jobId), storageName);
}

function blobStorageEnabled() {
  return process.env.VERCEL === "1" || Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function blobToken() {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token) throw new FileRequestError("Penyimpanan file belum terhubung. Hubungkan Vercel Blob Private ke proyek ini.", 503);
  return token;
}

function blobPath(jobId: string, { storageName, name }: StoredLocation) {
  validateJobId(jobId);
  const key = /^blob:([a-f0-9]{64})$/.exec(storageName)?.[1];
  if (!key) throw new FileRequestError("File tidak ditemukan.", 404);
  const filename = name.replace(/[?#%]/g, "_");
  return "mulindah/" + jobId + "/" + key + "/" + (/^\.+$/.test(filename) ? "file" : filename);
}

function validateUpload({ key, name, replaces, size, slot, mediaType }: Record<string, unknown>): Upload {
  const filename = typeof name === "string" ? name.trim() : "";
  if (typeof key !== "string" || !/^[a-f0-9]{32}$/.test(key) || !filename || filename.length > 255
    || /[\u0000-\u001f\u007f/\\]/.test(filename)) {
    throw new FileRequestError("Nama atau identitas file tidak valid.", 400);
  }
  if (replaces !== null && (typeof replaces !== "number" || !Number.isSafeInteger(replaces) || replaces < 1)) {
    throw new FileRequestError("File yang akan diganti tidak valid.", 400);
  }
  if (size !== null) {
    if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 1) {
      throw new FileRequestError("Pilih file yang berisi data.", 400);
    }
    if (size > MAX_JOB_FILE_BYTES) throw new FileRequestError("Ukuran file melebihi 500 MB.", 413);
  }
  if (slot == null && mediaType == null) return { key, name: filename, replaces, size };
  if (!isSashSlot(slot) || !isSashImageType(mediaType) || replaces !== null) {
    throw new FileRequestError("Pilih posisi selempang dan gambar PNG, JPEG, atau WebP.", 400);
  }
  return { key, name: filename, replaces, size, slot, mediaType };
}

async function existingUploadId(db: DatabaseQueries, jobId: string, userId: number, { key, name, size, slot }: Upload) {
  const existing = await db.get<{ id: number; uploaderId: number; name: string; size: number; pickupRemovedAt: number | null; slot: SashSlot | null }>(
    `SELECT id, uploaded_by AS uploaderId, original_name AS name, size_bytes AS size, pickup_removed_at AS pickupRemovedAt, sash_slot AS slot
    FROM job_files WHERE job_id = ? AND upload_key = ?`,
    jobId, key,
  );
  if (!existing) return null;
  if (existing.uploaderId !== userId || existing.name !== name || existing.slot !== (slot ?? null) || (size !== null && existing.size !== size)) {
    throw new FileRequestError("Identitas unggahan sudah digunakan untuk file lain.", 409);
  }
  if (existing.pickupRemovedAt !== null) throw new FileRequestError("File dihapus saat pengambilan. Pilih file lagi.", 409);
  return existing.id;
}

async function fileToReplace(db: DatabaseQueries, jobId: string, replaces: number | null, requiresDesign: boolean) {
  if (replaces !== null) {
    const file = await db.get<StoredLocation & { id: number }>(
      `SELECT id, storage_name AS storageName, original_name AS name FROM job_files
      WHERE id = ? AND job_id = ? AND replaced_at IS NULL AND pickup_removed_at IS NULL AND sash_slot IS NULL`,
      replaces, jobId,
    );
    if (!file) throw new FileRequestError("File sudah berubah. Muat ulang halaman untuk memilih file terbaru.", 409);
    return file;
  }
  if (requiresDesign && await db.value(
    "SELECT 1 FROM job_files WHERE job_id = ? AND replaced_at IS NULL AND pickup_removed_at IS NULL AND sash_slot IS NULL", jobId,
  )) {
    throw new FileRequestError("File desain sudah ada. Pilih Ganti file untuk memperbaruinya.", 409);
  }
  return null;
}

async function checkUploadJob(db: DatabaseQueries, jobId: string, userId: number, { replaces, slot }: Upload) {
  const user = await db.get<{ role: string; username: string }>(
    "SELECT COALESCE(role_override, role) AS role, username FROM users WHERE id = ? AND active = 1", userId,
  );
  const job = await readProductionJob(db, jobId);
  if (!job) throw new FileRequestError("Surat kerja tidak ditemukan.", 404);
  const photoAccess = user?.role === "photographer" && job.catalogKey === PHOTO_KEY && job.createdBy === userId;
  if (!user || (user.role !== "designer" && user.role !== "admin" && !photoAccess)) {
    throw new FileRequestError("Anda tidak memiliki akses untuk mengunggah file.", 403);
  }
  if (slot) {
    if (job.catalogKey !== SASH_KEY || job.status === "diambil") {
      throw new FileRequestError("Gambar posisi hanya tersedia untuk selempang yang belum diambil.", 409);
    }
    const replaced = await db.get<StoredLocation & { id: number }>(`
      SELECT id, storage_name AS storageName, original_name AS name FROM job_files
      WHERE job_id = ? AND sash_slot = ? AND replaced_at IS NULL AND pickup_removed_at IS NULL`, jobId, slot);
    return { replaced, designerUsername: null };
  }
  const restriction = uploadRestriction(job);
  if (restriction) throw new FileRequestError(restriction, 409);
  const replaced = await fileToReplace(db, jobId, replaces, Boolean(job.requiresDesign));
  return { replaced, designerUsername: job.requiresDesign && user.role === "designer" ? user.username : null };
}

function removeLocalFile(path: string) {
  return rm(path, { force: true }).catch((error: unknown) => {
    console.error("Could not remove an inactive local upload:", error);
  });
}

async function deleteStoredFile(jobId: string, file: StoredLocation) {
  if (file.storageName.startsWith("blob:")) {
    try {
      await del(blobPath(jobId, file), { token: blobToken(), abortSignal: AbortSignal.timeout(10_000) });
    } catch (error) {
      if (!(error instanceof BlobNotFoundError)) throw error;
    }
  } else {
    await rm(storagePath(jobId, file.storageName), { force: true });
  }
}

export async function queuePickupFileDeletion(db: DatabaseQueries, jobId: string, at: number) {
  await db.run(`UPDATE job_files SET pickup_removed_at = ?
    WHERE job_id = ? AND replaced_at IS NULL AND pickup_removed_at IS NULL`, at, jobId);
}

export async function removeDeletedOrderFiles(orderId: number) {
  const db = await getDatabase();
  const files = await db.all<StoredLocation & { jobId: string }>(
    `SELECT job_id AS jobId, storage_name AS storageName, original_name AS name
     FROM pending_order_files WHERE order_id = ?`, orderId);
  const results = await Promise.allSettled(files.map(async (file) => {
    await deleteStoredFile(file.jobId, file);
    await db.run("DELETE FROM pending_order_files WHERE order_id = ? AND job_id = ? AND storage_name = ?",
      orderId, file.jobId, file.storageName);
  }));
  for (const result of results) {
    if (result.status === "rejected") console.error("Could not remove an order upload:", result.reason);
  }
}

export async function deletePickupFiles(jobIds: string[]) {
  if (!jobIds.length) return true;
  try {
    const db = await getDatabase();
    const pending = await db.all<StoredLocation & { id: number; jobId: string }>(`
      SELECT id, job_id AS jobId, storage_name AS storageName, original_name AS name FROM job_files
      WHERE job_id IN (SELECT value FROM json_each(?)) AND pickup_removed_at IS NOT NULL AND deleted_at IS NULL`,
    JSON.stringify(jobIds));
    const results = await Promise.allSettled(pending.map(async (file) => {
      await deleteStoredFile(file.jobId, file);
      return file.id;
    }));
    const deleted = results.flatMap((result) => {
      if (result.status === "fulfilled") return [result.value];
      console.error("Could not delete a picked-up job's upload:", result.reason);
      return [];
    });
    if (deleted.length) {
      await db.run(`UPDATE job_files SET deleted_at = ?
        WHERE id IN (SELECT value FROM json_each(?)) AND job_id IN (SELECT value FROM json_each(?))
        AND deleted_at IS NULL`, Date.now(), JSON.stringify(deleted), JSON.stringify(jobIds));
    }
    return deleted.length === pending.length;
  } catch (error) {
    console.error("Could not process pickup file deletions:", error);
    return false;
  }
}

async function registerUpload(jobId: string, userId: number, upload: SizedUpload, storageName: string, installFile?: () => void) {
  const db = await getDatabase();
  const result = await db.transaction(async (tx) => {
    const saved = await existingUploadId(tx, jobId, userId, upload);
    if (saved !== null) return { id: saved, replaced: null };
    const { replaced, designerUsername } = await checkUploadJob(tx, jobId, userId, upload);
    installFile?.();
    const now = Date.now();
    if (replaced) await tx.run("UPDATE job_files SET replaced_at = ? WHERE id = ?", now, replaced.id);
    const file = await tx.run(
      `INSERT INTO job_files (job_id, original_name, storage_name, size_bytes, uploaded_by, created_at, upload_key, sash_slot, media_type)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      jobId, upload.name, storageName, upload.size, userId, now, upload.key, upload.slot ?? null, upload.mediaType ?? null,
    );
    await tx.run("UPDATE jobs SET updated_at = ?, designer_username = COALESCE(?, designer_username) WHERE id = ?",
      now, designerUsername, jobId);
    return { id: Number(file.lastInsertRowid), replaced };
  });

  if (result.replaced) {
    try {
      await deleteStoredFile(jobId, result.replaced);
    } catch (error) {
      console.error("Could not remove a replaced upload:", error);
    }
  }
  return result.id;
}

async function storeLocalFile(request: Request, jobId: string, userId: number) {
  if (blobStorageEnabled()) {
    blobToken();
    throw new FileRequestError("Muat ulang halaman untuk mengunggah ke penyimpanan cloud.", 400);
  }
  let name: string;
  try {
    name = decodeURIComponent(request.headers.get("x-file-name") ?? "");
  } catch {
    throw new FileRequestError("Nama file tidak valid.", 400);
  }
  const replacement = request.headers.get("x-replaces-file");
  const length = request.headers.get("content-length");
  const upload = validateUpload({
    key: request.headers.get("x-upload-key"),
    name,
    replaces: replacement === null ? null : Number(replacement),
    size: length === null ? null : Number(length),
    slot: request.headers.get("x-sash-slot"),
    mediaType: request.headers.get("x-image-type"),
  });
  if (!request.body) throw new FileRequestError("Pilih file yang berisi data.", 400);

  const db = await getDatabase();
  const saved = await existingUploadId(db, jobId, userId, upload);
  if (saved !== null) return saved;
  await checkUploadJob(db, jobId, userId, upload);

  const storageName = randomBytes(16).toString("hex");
  const destination = storagePath(jobId, storageName);
  const temporary = destination + ".part";
  let moved = false;
  try {
    await mkdir(jobDirectory(jobId), { recursive: true });
    let bytes = 0;
    const counter = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        bytes += chunk.length;
        if (bytes > MAX_JOB_FILE_BYTES) done(new FileRequestError("Ukuran file melebihi 500 MB.", 413));
        else done(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(request.body as NodeReadableStream<Uint8Array>), counter,
      createWriteStream(temporary, { flags: "wx" }), { signal: request.signal });
    if (!bytes || (upload.size !== null && upload.size !== bytes)) {
      throw new FileRequestError("Ukuran file tidak sesuai. Coba unggah lagi.", 400);
    }
    return await registerUpload(jobId, userId, { ...upload, size: bytes }, storageName, () => {
      renameSync(temporary, destination);
      moved = true;
    });
  } catch (error) {
    if (moved) await removeLocalFile(destination);
    throw error;
  } finally {
    if (!moved) await removeLocalFile(temporary);
  }
}

async function readBlob(pathname: string, token: string) {
  try {
    return await head(pathname, { token });
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
}

export async function handleJobFileUpload(request: Request, jobId: string, userId: number): Promise<UploadPreparation> {
  validateJobId(jobId);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return { id: await storeLocalFile(request, jobId, userId) };
  }

  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== "object" || body === null || !("action" in body)
    || (body.action !== "prepare" && body.action !== "complete")) {
    throw new FileRequestError("Permintaan unggah tidak valid.", 400);
  }
  const upload = validateUpload(body as Record<string, unknown>);
  if (upload.size === null) throw new FileRequestError("Ukuran file tidak valid.", 400);
  if (body.action === "prepare" && !blobStorageEnabled()) return { mode: "local" };

  const token = blobToken();
  const db = await getDatabase();
  const saved = await existingUploadId(db, jobId, userId, upload);
  if (saved !== null) return { id: saved };
  await checkUploadJob(db, jobId, userId, upload);

  // The same selection can be completed again after a lost response without overwriting a file.
  const key = createHash("sha256").update(JSON.stringify([jobId, userId, upload])).digest("hex");
  const storageName = "blob:" + key;
  const pathname = blobPath(jobId, { storageName, name: upload.name });
  const blob = await readBlob(pathname, token);
  if (blob && (blob.size !== upload.size || (upload.mediaType && blob.contentType !== upload.mediaType))) {
    throw new FileRequestError("Ukuran file tidak sesuai. Pilih file lagi.", 409);
  }
  if (body.action === "complete") {
    if (!blob) throw new FileRequestError("File belum tersimpan. Coba unggah lagi.", 409);
    return { id: await registerUpload(jobId, userId, { ...upload, size: upload.size }, storageName) };
  }
  if (blob) return { mode: "blob", uploaded: true };

  const clientToken = await generateClientTokenFromReadWriteToken({
    token,
    pathname,
    allowedContentTypes: [upload.mediaType ?? JOB_FILE_CONTENT_TYPE],
    maximumSizeInBytes: upload.size,
    validUntil: Date.now() + 60 * 60 * 1000,
    addRandomSuffix: false,
    allowOverwrite: false,
  });
  return { mode: "blob", uploaded: false, pathname, token: clientToken };
}

export async function streamJobFile(jobId: string, fileId: number, { preview, forPrinter }: { preview: boolean; forPrinter: boolean }) {
  const db = await getDatabase();
  const entry = await db.get<StoredLocation & { size: number; slot: SashSlot | null; mediaType: string | null }>(
    `SELECT original_name AS name, storage_name AS storageName, size_bytes AS size, sash_slot AS slot, media_type AS mediaType FROM job_files
    WHERE job_id = ? AND id = ? AND replaced_at IS NULL AND pickup_removed_at IS NULL
      AND (? = 0 OR NOT EXISTS (SELECT 1 FROM jobs j JOIN product_types p ON p.id = j.product_type_id
        WHERE j.id = job_files.job_id AND (j.production_status = 'kasir' OR p.catalog_key = 'foto')))`,
    jobId, fileId, Number(forPrinter),
  );
  if (!entry) throw new FileRequestError("File tidak ditemukan.", 404);
  const imageType = preview && entry.slot && isSashImageType(entry.mediaType) ? entry.mediaType : null;
  if (preview && !imageType) throw new FileRequestError("Pratinjau gambar tidak tersedia.", 404);

  if (entry.storageName.startsWith("blob:")) {
    const pathname = blobPath(jobId, entry);
    const signedToken = await issueSignedToken({
      token: blobToken(),
      pathname,
      operations: ["get"],
      validUntil: Date.now() + 5 * 60 * 1000,
    });
    const { presignedUrl } = await presignUrl(signedToken, { pathname, access: "private", operation: "get" });
    return new Response(null, {
      status: 302,
      headers: {
        Location: presignedUrl,
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  }

  const path = storagePath(jobId, entry.storageName);
  const file = await open(path, "r").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") throw new FileRequestError("File tidak ditemukan di server.", 404);
    throw error;
  });
  const encoded = encodeURIComponent(entry.name).replace(/['()*]/g, (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase());
  const fallback = entry.name.replace(/[^a-zA-Z0-9 _.()-]/g, "_");
  return new Response(Readable.toWeb(file.createReadStream()) as ReadableStream, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": (imageType ? "inline" : "attachment") + '; filename="' + fallback + '"; filename*=UTF-8' + "''" + encoded,
      "Content-Length": String(entry.size),
      "Content-Type": imageType ?? JOB_FILE_CONTENT_TYPE,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
