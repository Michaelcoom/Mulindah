import type { Metadata } from "next";
import { WorkspaceHeader } from "@/components/workspace-header";
import { requireRole } from "@/lib/auth";
import { readStock } from "@/lib/inventory";
import { readProductTypes } from "@/lib/orders";
import { StockList } from "./stock-list";

export const metadata: Metadata = { title: "Stok produk jadi" };

export default async function StockPage() {
  const user = await requireRole("admin");
  const [items, products] = await Promise.all([readStock(), readProductTypes()]);
  return (
    <>
      <WorkspaceHeader user={user} page="stock" />
      <main className="page-wrap">
        <StockList items={items} products={products.map(({ id, name, catalogKey }) => ({ id, name, catalogKey }))} />
      </main>
    </>
  );
}
