"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";

export type SearchOption = { value: string; label: string; group?: string };

function searchText(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^\p{L}\p{N}]+/gu, "");
}

function searchOptions(options: readonly SearchOption[], term: string) {
  if (!term) return { matches: options, showGroups: true };

  const exact: SearchOption[] = [];
  const prefixes: SearchOption[] = [];
  const partial: SearchOption[] = [];
  for (const option of options) {
    const name = searchText(option.label);
    if (name === term) exact.push(option);
    else if (name.startsWith(term)) prefixes.push(option);
    else if (name.includes(term)) partial.push(option);
  }
  const matches = [...exact, ...prefixes, ...partial];
  if (matches.length) return { matches, showGroups: false };

  return {
    matches: options.filter((option) => option.group && searchText(option.group).includes(term)),
    showGroups: true,
  };
}

export function SearchPicker({ label, options, value, onChange, required }: {
  label: string; options: readonly SearchOption[]; value: string; onChange: (value: string) => void; required?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const selected = options.find((option) => option.value === value);
  const term = searchText(query);
  const { matches, showGroups } = searchOptions(options, term);
  const active = Math.min(index, matches.length - 1);

  function choose(option: SearchOption) {
    onChange(option.value);
    setOpen(false);
    setQuery("");
  }

  function keyboard(event: KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault();
        if (!open) {
          setQuery("");
          setIndex(0);
          setOpen(true);
          return;
        }
        if (!matches.length) return;
        const direction = event.key === "ArrowDown" ? 1 : -1;
        const next = (active + direction + matches.length) % matches.length;
        setIndex(next);
        document.getElementById(`${id}-option-${next}`)?.scrollIntoView({ block: "nearest" });
        break;
      }
      case "Enter":
        if (open) {
          event.preventDefault();
          if (matches[active]) choose(matches[active]);
        }
        break;
      case "Escape":
        if (open) {
          event.preventDefault();
          setOpen(false);
        }
        break;
    }
  }

  return (
    <div className="relative grid min-w-0 content-start gap-1.5 text-sm">
      <label htmlFor={id} className="font-semibold">{label}</label>
      <div className="relative">
        <input ref={input} id={id} type="text" role="combobox" aria-autocomplete="list" aria-expanded={open}
          aria-controls={open ? `${id}-options` : undefined}
          aria-activedescendant={open && active >= 0 ? `${id}-option-${active}` : undefined}
          className="field-control pr-10" placeholder={open ? "Ketik untuk mencari…" : `Pilih ${label.toLowerCase()}`}
          value={open ? query : selected?.label ?? ""} autoComplete="off" required={required}
          onFocus={(event) => { if (!open) event.currentTarget.select(); }}
          onClick={() => { if (!open) { setQuery(""); setIndex(0); setOpen(true); } }}
          onChange={(event) => { setQuery(event.target.value); setIndex(0); setOpen(true); }}
          onBlur={() => setOpen(false)} onKeyDown={keyboard} />
        <button type="button" tabIndex={-1} aria-label={`Buka pilihan ${label}`}
          className="absolute inset-y-0 right-0 w-10 rounded-r-lg text-muted hover:text-accent"
          onMouseDown={(event) => event.preventDefault()} onClick={() => {
            if (!open) input.current?.focus();
            setQuery("");
            setIndex(0);
            setOpen(!open);
          }}>▾</button>
      </div>
      {open && (
        <div key={term} className="absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-auto overscroll-contain rounded-lg border border-line bg-paper p-1 shadow-lg">
          <ul id={`${id}-options`} role="listbox" aria-label={label}>
            {matches.map((option, optionIndex) => (
              <li key={option.value} role="presentation">
                {showGroups && option.group && matches[optionIndex - 1]?.group !== option.group && (
                  <p className="px-2.5 pt-2 pb-1 text-xs font-bold text-muted">{option.group}</p>
                )}
                <button type="button" role="option" id={`${id}-option-${optionIndex}`} aria-selected={option.value === value}
                  className={`block min-h-9 w-full rounded-md px-2.5 py-1.5 text-left hover:bg-surface ${active === optionIndex ? "bg-surface" : ""}`}
                  tabIndex={-1} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option)}>
                  {option.label}
                </button>
              </li>
            ))}
          </ul>
          {!matches.length && <p className="px-2.5 py-2 text-muted" role="status">Pilihan tidak ditemukan.</p>}
        </div>
      )}
    </div>
  );
}
