"use client";

import { useId, useState, type ReactNode } from "react";

export function FilterBar({ chips, children }: { chips: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {chips}
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="chip sm:ml-auto">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 7h16M7 12h10M10 17h4" />
          </svg>
          Filter lainnya
        </button>
      </div>
      <div id={id} hidden={!open}>{children}</div>
    </>
  );
}
