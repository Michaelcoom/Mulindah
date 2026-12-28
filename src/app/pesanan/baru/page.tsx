import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { WorkspaceHeader } from "@/components/workspace-header";
import { requireRole } from "@/lib/auth";
import { readOrderProducts } from "@/lib/orders";
import { withPriceLists } from "@/lib/price-list";
import { OrderForm } from "./order-form";

export const metadata: Metadata = { title: "Pesanan baru" };

export default async function NewOrderPage() {
  const user = await requireRole("designer", "photographer");
  const products = await withPriceLists(await readOrderProducts(user.role));

  return (
    <>
      <WorkspaceHeader user={user} page="orders" />
      <main className="page-wrap max-w-4xl">
        <Link href="/pesanan" className="text-sm font-semibold text-accent hover:underline">Semua pesanan</Link>
        <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Pesanan baru</h1>
        <OrderForm products={products} requestKey={randomUUID()} />
      </main>
    </>
  );
}
