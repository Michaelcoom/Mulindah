import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createClient as createLibsqlClient } from "@libsql/client/web";
import { createClient as createTursoClient } from "@tursodatabase/serverless/compat";
import SQLite from "better-sqlite3";
import { hashPassword, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "./password.ts";

type SqlValue = string | number | null;
export type SqlStatement = { sql: string; args: SqlValue[] };
type QueryResult = { rows: Record<string, unknown>[]; changes: number; lastInsertRowid?: number | bigint };
type Execute = (sql: string, args: SqlValue[]) => Promise<QueryResult>;
type RunInTransaction = <T>(work: (db: DatabaseTransaction) => Promise<T>) => Promise<T>;

type DatabaseSetupStage = "configuration" | "connection" | "schema-version" | "schema-files" | "schema-write" | "schema" | "admin";

export class DatabaseSetupError extends Error {
  readonly stage: DatabaseSetupStage;

  constructor(stage: DatabaseSetupStage, cause?: unknown) {
    super(`Database setup failed during ${stage}.`, { cause });
    this.stage = stage;
  }
}

type RemoteQueries = {
  execute: (statement: SqlStatement) => Promise<{
    columns: string[];
    rows: Record<number, unknown>[];
    rowsAffected: number;
    lastInsertRowid?: bigint;
  }>;
  executeMultiple: (sql: string) => Promise<void>;
};
type RemoteTransaction = RemoteQueries & {
  batch: (statements: SqlStatement[]) => Promise<unknown>;
  commit: () => Promise<void>;
  rollback: () => Promise<void>;
  close: () => void;
  closed: boolean;
};
type RemoteClient = RemoteQueries & {
  transaction: (mode: "write") => Promise<RemoteTransaction>;
  close: () => void;
};

function queries(execute: Execute, exec: (sql: string) => Promise<void>) {
  return {
    async all<T = unknown>(sql: string, ...args: SqlValue[]) {
      return (await execute(sql, args)).rows as T[];
    },
    async get<T = unknown>(sql: string, ...args: SqlValue[]) {
      return (await execute(sql, args)).rows[0] as T | undefined;
    },
    async value<T = unknown>(sql: string, ...args: SqlValue[]) {
      const row = (await execute(sql, args)).rows[0];
      return row ? Object.values(row)[0] as T : undefined;
    },
    async values<T = unknown>(sql: string, ...args: SqlValue[]) {
      return (await execute(sql, args)).rows.map((row) => Object.values(row)[0] as T);
    },
    async run(sql: string, ...args: SqlValue[]) {
      const { changes, lastInsertRowid } = await execute(sql, args);
      return { changes, lastInsertRowid };
    },
    exec,
  };
}

export type DatabaseQueries = ReturnType<typeof queries>;
export type DatabaseTransaction = DatabaseQueries & { batch: (statements: SqlStatement[]) => Promise<void> };
type ShopDatabase = DatabaseQueries & { transaction: RunInTransaction; close: () => void };

const runtime = globalThis as typeof globalThis & { mulindahDatabase?: Promise<ShopDatabase> };
const migrations = [
  "001-initial.sql", "002-order-entry.sql", "003-production.sql", "004-pickup-file-cleanup.sql", "005-transaction-recap.sql",
  "006-product-catalog.sql", "007-billing-and-recap.sql", "008-pickup-role.sql", "009-invoice-revisions.sql",
  "010-order-maintenance.sql", "011-hutang.sql", "012-invoice-prices.sql", "013-burn-cd.sql",
  "014-work-sheets.sql", "015-cashier.sql", "016-inventory.sql", "017-unit-prices.sql", "018-photo-sizes.sql",
  "019-photo-production.sql", "020-photo-print-finished.sql", "021-catalog.sql", "022-workbook.sql",
  "023-print-pricing.sql", "024-rounded-totals.sql", "025-oracal-pricing.sql",
  "026-nota-extras.sql",
];

function openLocalDatabase(): ShopDatabase {
  const dataDirectory = resolve(/* turbopackIgnore: true */ process.env.SHOP_DATA_DIR || "data");
  mkdirSync(dataDirectory, { recursive: true });
  const database = new SQLite(join(dataDirectory, "mulindah.sqlite"));

  try {
    database.pragma("foreign_keys = ON");
    database.pragma("journal_mode = WAL");
  } catch (error) {
    database.close();
    throw error;
  }

  const execute: Execute = async (sql, args) => {
    const statement = database.prepare(sql);
    if (statement.reader) {
      return { rows: statement.all(...args) as QueryResult["rows"], changes: 0 };
    }
    return { rows: [], ...statement.run(...args) };
  };
  const exec = async (sql: string) => { database.exec(sql); };
  const transactionQueries: DatabaseTransaction = {
    ...queries(execute, exec),
    async batch(statements) {
      for (const { sql, args } of statements) database.prepare(sql).run(...args);
    },
  };
  let tail: Promise<unknown> = Promise.resolve();

  // A SQLite connection belongs to one transaction across its awaited queries.
  function enqueue<T>(work: () => Promise<T>) {
    const result = tail.then(work);
    tail = result.catch(() => {});
    return result;
  }

  const transaction: RunInTransaction = (work) => enqueue(async () => {
    database.exec("BEGIN IMMEDIATE");
    try {
      const result = await work(transactionQueries);
      database.exec("COMMIT");
      return result;
    } catch (error) {
      if (database.inTransaction) database.exec("ROLLBACK");
      throw error;
    }
  });

  return {
    ...queries((sql, args) => enqueue(() => execute(sql, args)), (sql) => enqueue(() => exec(sql))),
    transaction,
    close: () => database.close(),
  };
}

async function connectHostedDatabase(url: string, authToken: string): Promise<RemoteClient> {
  const options = { url, authToken };
  const probe = { sql: "SELECT 1", args: [] };
  const libsql = createLibsqlClient(options);
  try {
    await libsql.execute(probe);
    return libsql;
  } catch (error) {
    libsql.close();
    // Newer Turso databases can use the serverless driver's Hrana v3 transport.
    const turso = createTursoClient(options);
    try {
      await turso.execute(probe);
      return turso;
    } catch {
      turso.close();
      throw error;
    }
  }
}

async function openHostedDatabase(url: string, authToken: string): Promise<ShopDatabase> {
  const client = await connectHostedDatabase(url, authToken);

  function remoteQueries(connection: RemoteQueries) {
    return queries(async (sql, args) => {
      const result = await connection.execute({ sql, args });
      const rows = result.rows.map((row) => Object.fromEntries(result.columns.map((column, index) => [column, row[index]])));
      return { rows, changes: result.rowsAffected, lastInsertRowid: result.lastInsertRowid };
    }, (sql) => connection.executeMultiple(sql));
  }

  const transaction: RunInTransaction = async (work) => {
    const tx = await client.transaction("write");
    try {
      const result = await work({
        ...remoteQueries(tx),
        async batch(statements) {
          if (statements.length) await tx.batch(statements);
        },
      });
      await tx.commit();
      return result;
    } catch (error) {
      if (!tx.closed) await tx.rollback().catch(() => {});
      throw error;
    } finally {
      tx.close();
    }
  };

  return { ...remoteQueries(client), transaction, close: () => client.close() };
}

async function readHostedVersion(db: DatabaseQueries) {
  const exists = await db.value("SELECT 1 FROM sqlite_schema WHERE name = 'mulindah_schema' AND type = 'table'");
  if (exists) return db.value<number>("SELECT version FROM mulindah_schema WHERE id = 1");
}

async function readLegacyHostedVersion(db: DatabaseQueries) {
  const tables = await db.values<string>(`SELECT name FROM sqlite_schema WHERE type = 'table'
    AND name IN ('users', 'orders', 'job_files', 'history')`);
  if (!tables.length) return 0;
  if (tables.length !== 4) throw new Error("The existing Mulindah database has an incomplete schema.");

  // Earlier deployments tracked their version in the SQLite header.
  const orders = await db.all<{ name: string }>("PRAGMA table_info('orders')");
  const files = await db.all<{ name: string }>("PRAGMA table_info('job_files')");
  const history = await db.all<{ name: string }>("PRAGMA table_info('history')");
  const hasRequestKey = orders.some(({ name }) => name === "request_key");
  const hasUploadKey = files.some(({ name }) => name === "upload_key");
  const hasPrintOpenedAt = history.some(({ name }) => name === "print_opened_at");
  if (hasUploadKey !== hasPrintOpenedAt || (hasUploadKey && !hasRequestKey)) {
    throw new Error("The existing Mulindah database has an incomplete migration.");
  }
  return hasUploadKey ? 3 : hasRequestKey ? 2 : 1;
}

async function migrate(db: ShopDatabase, hosted: boolean) {
  const readVersion = hosted ? readHostedVersion : (connection: DatabaseQueries) => connection.value<number>("PRAGMA user_version");
  let stage: DatabaseSetupStage = "schema-version";
  try {
    if (await readVersion(db) === migrations.length) return;

    await db.transaction(async (tx) => {
      const storedVersion = await readVersion(tx);
      const version = storedVersion ?? (hosted ? await readLegacyHostedVersion(tx) : undefined);
      if (version === undefined || version < 0 || version > migrations.length) {
        throw new Error(`Unsupported database schema version: ${version}`);
      }
      for (const migration of migrations.slice(version)) {
        stage = "schema-files";
        const sql = readFileSync(join(process.cwd(), "db", migration), "utf8");
        stage = "schema";
        await tx.exec(sql);
      }
      stage = "schema-version";
      if (hosted && storedVersion !== migrations.length) {
        await tx.run(`CREATE TABLE IF NOT EXISTS mulindah_schema (
          id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL
        ) STRICT`);
        await tx.run(`INSERT INTO mulindah_schema (id, version) VALUES (1, ?)
          ON CONFLICT(id) DO UPDATE SET version = excluded.version`, migrations.length);
      } else if (!hosted && version !== migrations.length) {
        await tx.exec(`PRAGMA user_version = ${migrations.length}`);
      }
    });
  } catch (error) {
    if (error instanceof Error && /\b(?:401|403|SQLITE_AUTH|SQLITE_READONLY|AUTH_JWT_INVALID)\b|not authorized|read.only|permission denied/i.test(error.message)) {
      stage = "schema-write";
    }
    throw new DatabaseSetupError(stage, error);
  }
}

export async function createInitialAdmin(db: DatabaseQueries, password: string) {
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH || !password.trim()) {
    throw new Error("Gunakan sandi sepanjang 8–128 karakter.");
  }
  const hash = await hashPassword(password);
  const now = Date.now();
  const result = await db.run(`INSERT INTO users (username, password_hash, role, created_at, updated_at)
    SELECT 'admin', ?, 'admin', ?, ? WHERE NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin' AND active = 1)
    ON CONFLICT(username) DO NOTHING`, hash, now, now);
  return result.changes > 0;
}

async function openDatabase() {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  const token = process.env.TURSO_AUTH_TOKEN?.trim();
  if ((!url || !token) && (url || token || process.env.VERCEL === "1")) {
    throw new DatabaseSetupError("configuration", new Error("Set both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN for the hosted database."));
  }
  let db: ShopDatabase | undefined;
  let stage: DatabaseSetupStage = "connection";

  try {
    db = url && token ? await openHostedDatabase(url, token) : openLocalDatabase();
    stage = "schema";
    await migrate(db, Boolean(url));
    stage = "admin";
    const password = process.env.SHOP_ADMIN_PASSWORD;
    if (url && password && !await db.value("SELECT 1 FROM users WHERE role = 'admin' AND active = 1 LIMIT 1")) {
      await createInitialAdmin(db, password);
    }
    return db;
  } catch (error) {
    db?.close();
    if (error instanceof DatabaseSetupError) throw error;
    throw new DatabaseSetupError(stage, error);
  }
}

export function getDatabase() {
  runtime.mulindahDatabase ??= openDatabase().catch((error: unknown) => {
    runtime.mulindahDatabase = undefined;
    throw error;
  });
  return runtime.mulindahDatabase;
}
