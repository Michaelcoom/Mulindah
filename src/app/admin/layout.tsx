import Link from "next/link";
import type { ReactNode } from "react";
import { WorkspaceHeader } from "@/components/workspace-header";
import { requireRole } from "@/lib/auth";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireRole("admin");
  return (
    <>
      <WorkspaceHeader user={user} page="admin" />
      <main className="page-wrap">
        <nav aria-label="Pengaturan admin" className="mb-5 flex flex-wrap gap-2">
          <Link href="/admin/pengguna" className="action-secondary">Pengguna</Link>
          <Link href="/admin/jenis" className="action-secondary">Jenis dan subjenis</Link>
          <Link href="/admin/ukuran-foto" className="action-secondary">Ukuran foto</Link>
          <Link href="/admin/riwayat" className="action-secondary">Riwayat</Link>
        </nav>
        {children}
      </main>
    </>
  );
}
