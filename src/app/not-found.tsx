import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-svh max-w-lg content-center gap-4 px-6 py-12">
      <h1 className="text-3xl font-bold tracking-tight">Halaman tidak tersedia</h1>
      <p className="text-muted">Periksa alamat halaman atau buka dasbor dengan akun Anda.</p>
      <Link href="/" className="w-fit font-semibold text-accent underline underline-offset-4">Kembali ke beranda</Link>
    </main>
  );
}
