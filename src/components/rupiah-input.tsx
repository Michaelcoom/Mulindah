"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";

type Props = {
  name?: string;
  "aria-label"?: string;
  placeholder?: string;
  required?: boolean;
  autoFocus?: boolean;
  selectOnFocus?: boolean;
  min?: number;
  max?: number;
  defaultValue?: string | number;
  value?: string | number;
  onValueChange?: (digits: string) => void;
};

function grouped(digits: string) {
  if (digits.length > 16) return digits;
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function RupiahInput({ value, defaultValue = "", onValueChange, min = 0, max = Number.MAX_SAFE_INTEGER,
  selectOnFocus, ...props }: Props) {
  const field = useRef<HTMLInputElement>(null);
  const [local, setLocal] = useState(String(defaultValue));
  const digits = String(value ?? local);
  const display = grouped(digits);

  useEffect(() => {
    const form = field.current?.form;
    if (!form || value !== undefined) return;
    const reset = () => setLocal(String(defaultValue));
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [defaultValue, value]);

  useEffect(() => {
    const invalid = digits && (!Number.isSafeInteger(Number(digits)) || Number(digits) < min || Number(digits) > max);
    field.current?.setCustomValidity(invalid ? `Masukkan nilai antara ${grouped(String(min))} dan ${grouped(String(max))} rupiah.` : "");
  }, [digits, min, max]);

  function change(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const text = input.value;
    const caret = input.selectionStart ?? text.length;
    // A pasted amount may already use Indonesian thousands separators.
    if (!/^[\d,]*$/.test(text) && !/^\d{1,3}(\.\d{3})+$/.test(text)) return;
    const next = text.replace(/[.,]/g, "").replace(/^0+(?=\d)/, "");
    const formatted = grouped(next);
    // Preserve the number of digits to the right when grouping changes mid-edit.
    let remaining = text.slice(caret).replace(/[.,]/g, "").length;
    let position = formatted.length;
    while (position && remaining) {
      if (formatted[--position] !== ",") remaining--;
    }
    if (formatted[position - 1] === "," && (event.nativeEvent as InputEvent).inputType !== "deleteContentForward") position--;
    input.value = formatted;
    input.setSelectionRange(position, position);
    if (value === undefined) setLocal(next);
    onValueChange?.(next);
  }

  return <input {...props} ref={field} className="field-control tabular-nums" type="text" inputMode="numeric"
    onPaste={(event) => {
      const pasted = event.clipboardData.getData("text");
      if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:\.\d{3})+)$/.test(pasted)) event.preventDefault();
    }}
    value={display} onChange={change} onFocus={selectOnFocus ? (event) => event.target.select() : undefined} />;
}
