import type { Metadata } from "next";
import { WorkspaceHeader } from "@/components/workspace-header";
import { requireRole } from "@/lib/auth";
import { SCAN_LABEL, type Role } from "@/lib/roles";
import { ScanPanel } from "./scan-panel";
import { ReadyOrders } from "./ready-orders";

function scanTitle(role: Role) {
  return role === "pickup" || role === "kasir" ? SCAN_LABEL[role] : "Scan SK";
}

export async function generateMetadata(): Promise<Metadata> {
  const user = await requireRole("pickup", "kasir", "admin");
  return { title: scanTitle(user.role) };
}

export default async function ScanPage() {
  const user = await requireRole("pickup", "kasir", "admin");

  return (
    <>
      <WorkspaceHeader user={user} page="scan" />
      <main className="page-wrap max-w-3xl">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{scanTitle(user.role)}</h1>
        <p className="mt-2 text-muted">
          {user.role === "pickup"
            ? "Pindai SK setelah pekerjaan selesai dicetak untuk menandainya siap diambil."
            : "Pindai nota untuk mengambil seluruh pesanan atau SK untuk satu jenis. File dihapus setelah pengambilan."}
        </p>
        <ScanPanel canOverride={user.role === "admin"} continuousCamera={user.role === "pickup"} />
        {user.role === "pickup" && <ReadyOrders />}
      </main>
    </>
  );
}
