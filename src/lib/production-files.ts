import "server-only";

import { randomBytes } from "node:crypto";
import { createWriteStream, renameSync } from "node:fs";
import { mkdir, open, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import type Database from "better-sqlite3";
import { getDatabase } from "@/lib/db";
import { readProductionJob, uploadRestriction, type JobFile } from "@/lib/production";
import { MAX_JOB_FILE_BYTES } from "@/lib/upload-limit";

type StoredFile = JobFile & { storageName: string; uploaderId: number };

export class FileRequestError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
  }
}

function jobDirectory(jobId: string) {
  if (!/^SK-[A-Z0-9-]+$/.test(jobId)) throw new FileRequestError("Surat kerja tidak ditemukan.", 404);
  return join(resolve(/* turbopackIgnore: true */ process.env.SHOP_UPLOAD_DIR || "uploads"), jobId);
}

function storagePath(jobId: string, storageName: string) {
  if (!/^[a-f0-9]{32}$/.test(storageName)) throw new FileRequestError("File tidak ditemukan.", 404);
  return join(jobDirectory(jobId), storageName);
}

function findUpload(db: Database.Database, jobId: string, key: string) {
  return db.prepare(`SELECT id, uploaded_by AS uploaderId, original_name AS name, size_bytes AS size
    FROM job_files WHERE job_id = ? AND upload_key = ?`).get(jobId, key) as
    Pick<StoredFile, "id" | "uploaderId" | "name" | "size"> | undefined;
}

function fileToReplace(db: Database.Database, jobId: string, replaces: number | null, requiresDesign: boolean) {
  if (replaces !== null) {
    const file = db.prepare("SELECT storage_name FROM job_files WHERE id = ? AND job_id = ? AND replaced_at IS NULL")
      .pluck().get(replaces, jobId) as string | undefined;
    if (!file) throw new FileRequestError("File sudah berubah. Muat ulang halaman untuk memilih file terbaru.", 409);
    return file;
  }
  if (requiresDesign && db.prepare("SELECT 1 FROM job_files WHERE job_id = ? AND replaced_at IS NULL").get(jobId)) {
    throw new FileRequestError("File desain sudah ada. Pilih Ganti file untuk memperbaruinya.", 409);
  }
  return null;
}

function checkUploadJob(db: Database.Database, jobId: string, userId: number) {
  const user = db.prepare("SELECT role, username FROM users WHERE id = ? AND active = 1").get(userId) as
    { role: string; username: string } | undefined;
  if (user?.role !== "designer" && user?.role !== "admin") throw new FileRequestError("Anda tidak memiliki akses untuk mengunggah file.", 403);
  const job = readProductionJob(db, jobId);
  if (!job) throw new FileRequestError("Surat kerja tidak ditemukan.", 404);
  const restriction = uploadRestriction(job);
  if (restriction) throw new FileRequestError(restriction, 409);
  return { ...job, designerUsername: job.requiresDesign && user.role === "designer" ? user.username : null };
}

function removeFile(path: string) {
  return rm(path, { force: true }).catch((error: unknown) => {
    console.error("Could not remove an inactive upload:", error);
  });
}

export async function storeJobFile(request: Request, jobId: string, userId: number) {
  const uploadKey = request.headers.get("x-upload-key") ?? "";
  let name = "";
  try {
    name = decodeURIComponent(request.headers.get("x-file-name") ?? "").trim();
  } catch {
    throw new FileRequestError("Nama file tidak valid.", 400);
  }
  if (!/^[a-f0-9]{32}$/.test(uploadKey) || !name || name.length > 255 || /[\u0000-\u001f\u007f/\\]/.test(name)) {
    throw new FileRequestError("Nama atau identitas file tidak valid.", 400);
  }
  const rawReplacement = request.headers.get("x-replaces-file");
  const replaces = rawReplacement === null ? null : Number(rawReplacement);
  if (replaces !== null && (!Number.isSafeInteger(replaces) || replaces < 1)) {
    throw new FileRequestError("File yang akan diganti tidak valid.", 400);
  }
  const lengthHeader = request.headers.get("content-length");
  const length = lengthHeader === null ? null : Number(lengthHeader);
  if (length !== null && length > MAX_JOB_FILE_BYTES) throw new FileRequestError("Ukuran file melebihi 500 MB.", 413);
  if (!request.body || length === 0) throw new FileRequestError("Pilih file yang berisi data.", 400);

  const db = getDatabase();
  function existingId() {
    const existing = findUpload(db, jobId, uploadKey);
    if (!existing) return null;
    if (existing.uploaderId !== userId || existing.name !== name || (length !== null && existing.size !== length)) {
      throw new FileRequestError("Identitas unggahan sudah digunakan untuk file lain.", 409);
    }
    return existing.id;
  }

  const directory = jobDirectory(jobId);
  const alreadySaved = existingId();
  if (alreadySaved !== null) return alreadySaved;
  const job = checkUploadJob(db, jobId, userId);
  fileToReplace(db, jobId, replaces, Boolean(job.requiresDesign));

  const storageName = randomBytes(16).toString("hex");
  const destination = storagePath(jobId, storageName);
  const temporary = `${destination}.part`;
  let moved = false;
  let result: { id: number; replacedName: string | null };
  try {
    await mkdir(directory, { recursive: true });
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
    if (!bytes || (length !== null && length !== bytes)) throw new FileRequestError("Ukuran file tidak sesuai. Coba unggah lagi.", 400);

    result = db.transaction(() => {
      const saved = existingId();
      if (saved !== null) return { id: saved, replacedName: null };
      const current = checkUploadJob(db, jobId, userId);
      const replacedName = fileToReplace(db, jobId, replaces, Boolean(current.requiresDesign));
      const now = Date.now();
      renameSync(temporary, destination);
      moved = true;
      const file = db.prepare(`INSERT INTO job_files (job_id, original_name, storage_name, size_bytes, uploaded_by, created_at, upload_key)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(jobId, name, storageName, bytes, userId, now, uploadKey);
      if (replacedName !== null) db.prepare("UPDATE job_files SET replaced_at = ? WHERE id = ?").run(now, replaces);
      db.prepare("UPDATE jobs SET updated_at = ?, designer_username = COALESCE(?, designer_username) WHERE id = ?")
        .run(now, current.designerUsername, jobId);
      return { id: Number(file.lastInsertRowid), replacedName };
    }).immediate();
  } catch (error) {
    if (moved) await removeFile(destination);
    throw error;
  } finally {
    if (!moved) await removeFile(temporary);
  }

  if (result.replacedName && /^[a-f0-9]{32}$/.test(result.replacedName)) {
    await removeFile(storagePath(jobId, result.replacedName));
  }
  return result.id;
}

export async function streamJobFile(jobId: string, fileId: number) {
  const entry = getDatabase().prepare(`SELECT original_name AS name, storage_name AS storageName, size_bytes AS size
    FROM job_files WHERE job_id = ? AND id = ? AND replaced_at IS NULL`).get(jobId, fileId) as
    Pick<StoredFile, "name" | "storageName" | "size"> | undefined;
  if (!entry) throw new FileRequestError("File tidak ditemukan.", 404);

  const path = storagePath(jobId, entry.storageName);
  const file = await open(path, "r").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") throw new FileRequestError("File tidak ditemukan di server.", 404);
    throw error;
  });
  const encoded = encodeURIComponent(entry.name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  const fallback = entry.name.replace(/[^a-zA-Z0-9 _.()-]/g, "_");
  return new Response(Readable.toWeb(file.createReadStream()) as ReadableStream, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`,
      "Content-Length": String(entry.size),
      "Content-Type": "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
