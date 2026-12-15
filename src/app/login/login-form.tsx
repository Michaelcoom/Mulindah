"use client";

import { useActionState } from "react";
import { login, type LoginState } from "./actions";

const initialState: LoginState = { error: null };
const inputClass = "field-control mt-2 py-3";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, initialState);

  return (
    <form action={action} className="grid gap-5">
      <div>
        <label htmlFor="username" className="text-sm font-semibold">Nama pengguna</label>
        <input id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
          maxLength={48} required className={inputClass} />
      </div>
      <div>
        <label htmlFor="password" className="text-sm font-semibold">Kata sandi</label>
        <input id="password" name="password" type="password" autoComplete="current-password"
          maxLength={128} required className={inputClass} />
      </div>
      {state.error && (
        <p role="alert" className="form-error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending}
        className="action-primary min-h-12 text-base">
        {pending ? "Sedang masuk…" : "Masuk"}
      </button>
    </form>
  );
}
