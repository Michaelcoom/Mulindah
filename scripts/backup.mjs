import { constants } from "node:fs";
import { copyFile, lstat, mkdir, mkdtemp, realpath, rename, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import Database from "better-sqlite3";

const databaseName = "mulindah.sqlite";
const partialPrefix = ".mulindah-partial-";
const maxAttempts = 3;

class FileRemoved extends Error {}

function activeFiles(db) {
  const version = db.pragma("user_version", { simple: true });
  return version >= 4 ? "replaced_at IS NULL AND pickup_removed_at IS NULL" : "replaced_at IS NULL";
}

function snapshotFiles(path) {
  const db = new Database(path, { fileMustExist: true });
  try {
    db.pragma("journal_mode = DELETE");
    if (db.pragma("quick_check", { simple: true }) !== "ok" || db.pragma("foreign_key_check").length) {
      throw new Error("The backup database did not pass SQLite integrity checks.");
    }
    return db.prepare(`SELECT id, job_id, storage_name, size_bytes FROM job_files WHERE ${activeFiles(db)} ORDER BY id`).all();
  } finally {
    db.close();
  }
}

async function copyUploads(source, uploads, copyRoot, files) {
  await mkdir(copyRoot, { recursive: true });
  for (const file of files) {
    if (!/^SK-[A-Z0-9-]+$/.test(file.job_id) || !/^[a-f0-9]{32}$/.test(file.storage_name)) {
      throw new Error(`Invalid upload path for file record ${file.id}.`);
    }
    const from = join(uploads, file.job_id, file.storage_name);
    const directory = join(copyRoot, file.job_id);
    await mkdir(directory, { recursive: true });
    try {
      const info = await lstat(from);
      if (!info.isFile() || info.size !== file.size_bytes) throw new Error(`Upload ${file.id} has an unexpected size or type.`);
      const target = join(directory, file.storage_name);
      await copyFile(from, target, constants.COPYFILE_EXCL);
      if ((await lstat(target)).size !== file.size_bytes) throw new Error(`Copied upload ${file.id} has an unexpected size.`);
    } catch (error) {
      if (error.code === "ENOENT") {
        if (!source.prepare(`SELECT 1 FROM job_files WHERE id = ? AND ${activeFiles(source)}`).get(file.id)) throw new FileRemoved();
        throw new Error(`Upload ${file.id} for ${file.job_id} is missing from the server.`);
      }
      throw error;
    }
  }
}

async function backup(destination) {
  const sourceDir = resolve(process.env.SHOP_DATA_DIR || "data");
  const uploads = resolve(process.env.SHOP_UPLOAD_DIR || "uploads");
  const requestedRoot = resolve(destination);
  await mkdir(requestedRoot, { recursive: true });
  const root = await realpath(requestedRoot);

  const source = new Database(join(sourceDir, databaseName), { readonly: true, fileMustExist: true });
  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const staging = await mkdtemp(join(root, partialPrefix));
      let published = false;
      try {
        const database = join(staging, databaseName);
        await source.backup(database);
        const files = snapshotFiles(database);
        await copyUploads(source, uploads, join(staging, "uploads"), files);
        const stamp = new Date().toISOString().replace(/[:.]/g, "-");
        const suffix = basename(staging).slice(partialPrefix.length);
        const result = join(root, `mulindah-${stamp}-${suffix}`);
        await rename(staging, result);
        published = true;
        console.log(`Backup complete (${files.length} active files): ${result}`);
        return;
      } catch (error) {
        if (!(error instanceof FileRemoved)) throw error;
        if (attempt === maxAttempts) throw new Error("Files were removed during each backup attempt. Run again after file changes finish.");
      } finally {
        if (!published && dirname(staging) === root && basename(staging).startsWith(partialPrefix)) {
          await rm(staging, { recursive: true, force: true });
        }
      }
    }
  } finally {
    source.close();
  }
}

try {
  try {
    process.loadEnvFile(".env.local");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const [destination, ...rest] = process.argv.slice(2);
  if (!destination || rest.length) throw new Error('Usage: npm run backup -- "E:\\Mulindah-Backup"');
  await backup(destination);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
