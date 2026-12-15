"use client";

import { useEffect, useId, useRef, useState } from "react";

export function PasswordField({ label, autoComplete, minLength }: {
  label: string; autoComplete: "current-password" | "new-password"; minLength?: number;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [visible, setVisible] = useState(false);
  const action = visible ? "Sembunyikan" : "Tampilkan";

  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const hide = () => setVisible(false);
    form.addEventListener("reset", hide);
    return () => form.removeEventListener("reset", hide);
  }, []);

  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      <div className="flex gap-2">
        <input ref={input} id={id} name="password" type={visible ? "text" : "password"} autoComplete={autoComplete}
          minLength={minLength} maxLength={128} required autoCapitalize="none" spellCheck={false}
          className="field-control password-control" />
        <button type="button" className="action-secondary shrink-0 px-2.5" aria-controls={id}
          aria-label={`${action} ${label.toLowerCase()}`} onClick={() => setVisible((previous) => !previous)}>
          {action}
        </button>
      </div>
    </div>
  );
}
