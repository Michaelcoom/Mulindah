import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import Database from "better-sqlite3";

const runtime = globalThis as typeof globalThis & { mulindahDatabase?: Database.Database };
const migrations = ["001-initial.sql", "002-order-entry.sql", "003-production.sql"];

export function getDatabase(): Database.Database {
  if (runtime.mulindahDatabase) return runtime.mulindahDatabase;

  const dataDirectory = resolve(/* turbopackIgnore: true */ process.env.SHOP_DATA_DIR || "data");
  mkdirSync(dataDirectory, { recursive: true });
  const database = new Database(join(dataDirectory, "mulindah.sqlite"));

  try {
    database.pragma("foreign_keys = ON");
    database.pragma("journal_mode = WAL");
    if (database.pragma("user_version", { simple: true }) !== migrations.length) {
      database.transaction(() => {
        const version = database.pragma("user_version", { simple: true }) as number;
        if (version < 0 || version > migrations.length) throw new Error(`Unsupported database schema version: ${version}`);

        for (const migration of migrations.slice(version)) {
          database.exec(readFileSync(join(process.cwd(), "db", migration), "utf8"));
        }
        database.pragma(`user_version = ${migrations.length}`);
      }).immediate();
    }
  } catch (error) {
    database.close();
    throw error;
  }

  runtime.mulindahDatabase = database;
  return database;
}
