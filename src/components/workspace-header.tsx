import Link from "next/link";
import { logout } from "@/app/login/actions";
import { ThemeToggle } from "@/components/theme-toggle";
import { QueueSound } from "@/components/queue-sound";
import { Brand } from "@/components/brand";
import type { SessionUser } from "@/lib/auth";
import { ROLE_LABEL, SCAN_LABEL } from "@/lib/roles";

export function WorkspaceHeader({ user, page = "dashboard", queueCursor, printQueueSize }: {
  user: SessionUser; queueCursor?: number; printQueueSize?: number; page?: "dashboard" | "orders" | "scan" | "recap" | "admin" | "stock" | "photoSizes";
}) {
  const linkClass = "rounded-lg px-3 py-2 text-sm font-semibold text-muted hover:text-accent aria-[current=page]:bg-surface aria-[current=page]:text-accent";

  return (
    <header className="glass-bar border-b border-line">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-5 gap-y-3 px-4 py-3.5 sm:px-8">
        <Link href="/" aria-label="Mulindah, beranda" className="rounded-lg"><Brand /></Link>
        <nav className="order-last -mx-1 flex w-full flex-1 basis-full flex-wrap gap-1 sm:order-none sm:mx-0 sm:w-auto sm:basis-auto sm:gap-2" aria-label="Navigasi utama">
          {user.role !== "pickup" && (
            <Link href={`/dashboard/${user.role}`} aria-current={page === "dashboard" ? "page" : undefined} className={linkClass}>Dasbor</Link>
          )}
          {user.role !== "cetak" && user.role !== "pickup" && (
            <Link href="/pesanan" aria-current={page === "orders" ? "page" : undefined} className={linkClass}>Pesanan</Link>
          )}
          {(user.role === "admin" || user.role === "kasir" || user.role === "pickup") && (
            <Link href="/scan" aria-current={page === "scan" ? "page" : undefined} className={linkClass}>
              {user.role === "admin" ? "Scan" : SCAN_LABEL[user.role]}
            </Link>
          )}
          {(user.role === "kasir" || user.role === "admin") && (
            <Link href="/rekap" aria-current={page === "recap" ? "page" : undefined} className={linkClass}>Rekap transaksi</Link>
          )}
          {user.role === "admin" && (
            <>
              <Link href="/stok" aria-current={page === "stock" ? "page" : undefined} className={linkClass}>Stok</Link>
              <Link href="/ukuran-foto" aria-current={page === "photoSizes" ? "page" : undefined} className={linkClass}>Ukuran foto</Link>
              <Link href="/admin" aria-current={page === "admin" ? "page" : undefined} className={linkClass}>Admin</Link>
            </>
          )}
        </nav>
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-4">
          {(user.role === "kasir" || user.role === "designer" || user.role === "cetak") &&
            <QueueSound role={user.role} userId={user.id} initialCursor={queueCursor} printQueueSize={printQueueSize} />}
          <ThemeToggle />
          <div className="min-w-0 text-right">
            <p className="max-w-24 truncate text-sm font-semibold sm:max-w-48" title={user.username}>{user.username}</p>
            <p className="text-sm text-muted">{ROLE_LABEL[user.role]}</p>
          </div>
          <form action={logout}>
            <button type="submit" className="action-secondary min-h-10 px-3">Keluar</button>
          </form>
        </div>
      </div>
    </header>
  );
}
