"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";

export type AdminResult = { error: string } | { message: string };

export function AdminForm({ action, children, submit, resetOnSuccess = false, compact = false }: {
  action: (form: FormData) => Promise<AdminResult>; children: ReactNode; submit: string;
  resetOnSuccess?: boolean; compact?: boolean;
}) {
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<AdminResult | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    inFlight.current = true;
    setPending(true);
    setResult(null);
    try {
      const response = await action(fields);
      if ("message" in response && resetOnSuccess) form.reset();
      setResult(response);
    } catch {
      setResult({ error: "Perubahan gagal disimpan. Muat ulang halaman dan coba lagi." });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <form onSubmit={save}>
      <fieldset disabled={pending} className="grid min-w-0 gap-3">
        {children}
        {result && ("error" in result
          ? <p role="alert" className="form-error">{result.error}</p>
          : <p role="status" className="text-sm font-semibold text-emerald-800">{result.message}</p>)}
        <div>
          <button type="submit" className={compact ? "action-secondary" : "action-primary"} disabled={pending}>
            {pending ? "Menyimpan…" : submit}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
