import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { getCurrentUser } from "@/lib/auth";
import { roleHome } from "@/lib/roles";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk" };

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(roleHome(user.role));

  return (
    <main className="grid min-h-svh place-items-center px-4 py-8 sm:px-8">
      <div className="grid w-full max-w-[58rem] overflow-hidden rounded-2xl border border-line bg-paper shadow-[0_12px_45px_#593c151c] md:grid-cols-2">
        <section className="px-6 py-8 sm:p-12 lg:p-14">
          <Brand className="h-14" />
          <div className="mt-10 mb-7 md:mt-14">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Masuk</h1>
            <p className="mt-2.5 text-muted">Gunakan akun percetakan Anda.</p>
          </div>
          <LoginForm />
        </section>
        <aside className="login-art-panel hidden flex-col justify-between gap-4 p-10 md:flex lg:p-12" aria-label="Sistem percetakan">
          <div aria-hidden="true" className="ticket-art" />
          <div>
            <p className="text-2xl font-semibold tracking-tight">Surat Kerja &amp; Nota</p>
            <p className="mt-2 max-w-64 leading-relaxed text-[#f0ddba]">Kelola pesanan dari desain hingga pengambilan.</p>
          </div>
        </aside>
      </div>
    </main>
  );
}
