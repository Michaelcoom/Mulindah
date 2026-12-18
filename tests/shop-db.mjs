import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";

// Resolve the Next.js server module marker and project aliases in Node's test runner.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { shortCircuit: true, url: "data:text/javascript," };
    if (specifier.startsWith("@/lib/")) return next(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    return next(specifier, context);
  },
});

const { getDatabase } = await import("../src/lib/db.ts");
const directory = mkdtempSync(join(tmpdir(), "mulindah-test-"));
process.env.SHOP_DATA_DIR = directory;
delete process.env.TURSO_DATABASE_URL;
delete process.env.TURSO_AUTH_TOKEN;
delete process.env.VERCEL;
export const db = await getDatabase();
after(() => {
  db.close();
  rmSync(directory, { recursive: true, force: true });
});
