import type { Metadata } from "next";
import { AdminForm } from "@/components/admin-form";
import { StatusBadge } from "@/components/status-badge";
import { requireRole } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { ROLE_LABEL, ROLES, type Role } from "@/lib/roles";
import { addUser, resetUserPassword, saveUserAccess } from "./actions";

export const metadata: Metadata = { title: "Pengguna" };

export default async function UsersPage() {
  const admin = await requireRole("admin");
  const users = await (await getDatabase()).all("SELECT id, username, role, active FROM users ORDER BY active DESC, username") as
    { id: number; username: string; role: Role; active: 0 | 1 }[];

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Pengguna</h1>
      <section aria-labelledby="new-user" className="panel mt-5 p-4 sm:p-5">
        <h2 id="new-user" className="mb-4 text-xl font-bold">Tambah pengguna</h2>
        <AdminForm action={addUser} submit="Buat akun" resetOnSuccess>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1.5 text-sm font-semibold">
              Nama pengguna
              <input name="username" required maxLength={48} autoCapitalize="none" autoComplete="off" className="field-control" />
            </label>
            <RoleField role="designer" />
            <PasswordField label="Kata sandi awal" />
          </div>
        </AdminForm>
      </section>
      <section aria-label="Daftar pengguna" className="mt-5 grid gap-4 lg:grid-cols-2">
        {users.map((user) => (
          <article key={user.id} className="panel min-w-0 p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold wrap-anywhere">{user.username}{user.id === admin.id && " (Anda)"}</h2>
              <StatusBadge label={user.active ? "Aktif" : "Nonaktif"} tone={user.active ? "success" : "neutral"} />
            </div>
            <AdminForm action={saveUserAccess.bind(null, user.id)} submit="Simpan akses" compact>
              <div className="grid gap-2 sm:grid-cols-2">
                <RoleField key={user.role} role={user.role} />
                <div className="grid gap-1.5 text-sm font-semibold">
                  <label htmlFor={`active-${user.id}`}>Status akun</label>
                  <select key={user.active} id={`active-${user.id}`} name="active" defaultValue={user.active} className="field-control">
                    <option value="1">Aktif</option><option value="0">Nonaktif</option>
                  </select>
                </div>
              </div>
            </AdminForm>
            <details className="mt-4 border-t border-line pt-3">
              <summary className="cursor-pointer text-sm font-semibold text-accent">Atur ulang kata sandi</summary>
              <div className="mt-3">
                <AdminForm action={resetUserPassword.bind(null, user.id)} submit="Simpan kata sandi" compact resetOnSuccess>
                  <PasswordField label="Kata sandi baru" />
                </AdminForm>
              </div>
            </details>
          </article>
        ))}
      </section>
    </>
  );
}

function RoleField({ role }: { role: Role }) {
  return (
    <div className="grid gap-1.5 text-sm font-semibold">
      <label>
        <span>Peran</span>
        <select name="role" aria-label="Peran" defaultValue={role} className="field-control mt-1.5">
          {ROLES.map((item) => <option key={item} value={item}>{ROLE_LABEL[item]}</option>)}
        </select>
      </label>
    </div>
  );
}

function PasswordField({ label }: { label: string }) {
  return (
    <label className="grid gap-1.5 text-sm font-semibold">
      {label}
      <input type="password" name="password" required minLength={8} maxLength={128} autoComplete="new-password" className="field-control" />
    </label>
  );
}
