"use client";

import { useEffect, useId, useRef, useState } from "react";

export function PasswordField({ label, autoComplete, minLength }: {
  label: string; autoComplete: "current-password" | "new-password"; minLength?: number;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [visible, setVisible] = useState(false);
  const action = `${visible ? "Sembunyikan" : "Tampilkan"} ${label.toLowerCase()}`;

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
      <div className="relative">
        <input ref={input} id={id} name="password" type={visible ? "text" : "password"} autoComplete={autoComplete}
          minLength={minLength} maxLength={128} required autoCapitalize="none" spellCheck={false}
          className="field-control password-control pr-12" />
        <button type="button" className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center rounded-lg text-muted hover:text-accent"
          aria-controls={id} aria-label={action} title={action} onClick={() => setVisible((previous) => !previous)}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {visible ? (
              <path d="M3 3l18 18M9.5 5.8A10 10 0 0 1 12 5.5c6.5 0 10 6.5 10 6.5a18 18 0 0 1-3.2 3.9M6 7.5A17 17 0 0 0 2 12s3.5 6.5 10 6.5a10 10 0 0 0 5.2-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2" />
            ) : (
              <>
                <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z" />
                <circle cx="12" cy="12" r="3" />
              </>
            )}
          </svg>
        </button>
      </div>
    </div>
  );
}
