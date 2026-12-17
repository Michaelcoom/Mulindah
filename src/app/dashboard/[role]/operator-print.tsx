"use client";

import { useActionState, useId, useRef, useState } from "react";
import { startOperatorPrint } from "@/app/print-actions";

export function OperatorPrint({ jobId, names }: { jobId: string; names: string[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const formId = useId();
  const [name, setName] = useState("");
  const [state, submit, pending] = useActionState(startOperatorPrint.bind(null, jobId), { error: null });

  return (
    <>
      <button type="button" className="row-target action-primary whitespace-nowrap" onClick={() => {
        setName("");
        dialog.current?.showModal();
      }}>Cetak SK</button>
      <dialog ref={dialog} aria-labelledby={`${formId}-title`}
        onCancel={(event) => { if (pending) event.preventDefault(); }}
        className="operator-dialog">
        <form action={submit} className="grid gap-4">
          <div>
            <h3 id={`${formId}-title`} className="text-xl font-bold">Cetak surat kerja</h3>
            <p className="mt-1 text-sm text-muted">{jobId}</p>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={`${formId}-name`} className="text-sm font-semibold">Nama operator</label>
            <input id={`${formId}-name`} name="operator" required maxLength={80} autoFocus autoComplete="off"
              list={names.length ? `${formId}-names` : undefined} className="field-control" value={name}
              onChange={(event) => setName(event.target.value)} />
            {names.length > 0 && (
              <datalist id={`${formId}-names`} aria-label="Operator terakhir">
                {names.map((operator) => <option key={operator} value={operator} />)}
              </datalist>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" name="all" defaultChecked />
            Cetak semua SK yang siap untuk pesanan ini
          </label>
          {state.error && <p role="alert" className="form-error">{state.error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="action-secondary" disabled={pending} onClick={() => dialog.current?.close()}>Batal</button>
            <button type="submit" className="action-primary" disabled={pending || !name.trim()}>
              {pending ? "Menyiapkan…" : "Buka pratinjau"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
