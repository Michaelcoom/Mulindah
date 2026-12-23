import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { readCatalogSettings } from "@/lib/catalog-admin";
import { CatalogEditor } from "./catalog-editor";

export const metadata: Metadata = { title: "Jenis dan subjenis" };

export default async function CatalogPage() {
  await requireRole("admin");
  return <CatalogEditor {...await readCatalogSettings()} />;
}
