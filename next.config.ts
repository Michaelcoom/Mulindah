import type { NextConfig } from "next";

const config: NextConfig = {
  distDir: process.env.SHOP_BUILD_DIR || ".next",
  poweredByHeader: false,
  serverExternalPackages: ["better-sqlite3"],
  outputFileTracingIncludes: { "/*": ["./db/*.sql"] },
};

export default config;
