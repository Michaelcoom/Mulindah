"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { overridePickup, scanTicket, type ScanResult } from "./actions";
import { CameraScanner } from "./camera-scanner";

const appearance = {
  error: "border-red-200 bg-red-50 text-red-950",
  payment: "border-amber-300 bg-amber-50 text-amber-950",
  success: "border-emerald-300 bg-emerald-50 text-emerald-950",
};

const connectionError: ScanResult = {
  status: "error", title: "Scan gagal", message: "Sambungan ke server terputus. Coba lagi.",
};

export function ScanPanel({ canOverride, continuousCamera }: { canOverride: boolean; continuousCamera: boolean }) {
  const scanner = useRef<HTMLInputElement>(null);
  const queue = useRef(Promise.resolve());
  const [pending, setPending] = useState(0);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string>();

  useEffect(() => {
    const focusWhenIdle = () => {
      if (document.activeElement === document.body) scanner.current?.focus({ preventScroll: true });
    };
    focusWhenIdle();
    window.addEventListener("focus", focusWhenIdle);
    return () => window.removeEventListener("focus", focusWhenIdle);
  }, []);

  function restoreEmptyFocus() {
    requestAnimationFrame(() => {
      if (document.hasFocus() && document.activeElement === document.body) {
        scanner.current?.focus({ preventScroll: true });
      }
    });
  }

  function submitScan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const field = scanner.current;
    if (!field) return;
    const code = field.value;
    field.value = "";
    field.focus({ preventScroll: true });
    if (!code.trim()) return;
    setCameraError(undefined);
    void processScan(code);
  }

  function processScan(code: string) {
    setPending((count) => count + 1);
    setResult(null);
    queue.current = queue.current.then(async () => {
      try {
        const outcome = await scanTicket(code);
        setResult(outcome);
        if (continuousCamera && outcome.status === "success") window.dispatchEvent(new Event("pickup-ready"));
      } catch {
        setCameraOpen(false);
        setResult(connectionError);
      } finally {
        setPending((count) => count - 1);
        restoreEmptyFocus();
      }
    });
    return queue.current;
  }

  function finishOverride(jobId: string, outcome: ScanResult) {
    setResult((previous) => previous?.status === "payment" && previous.id === jobId ? outcome : previous);
    scanner.current?.focus({ preventScroll: true });
  }

  return (
    <>
      {cameraOpen ? (
        <CameraScanner onClose={(message) => {
          setCameraOpen(false);
          setCameraError(message);
        }} onScan={async (code) => {
          if (!continuousCamera) setCameraOpen(false);
          await processScan(code);
        }} />
      ) : (
        <form onSubmit={submitScan} className="panel mt-5 flex flex-wrap items-end gap-3 p-4 sm:p-5">
          <button type="button" className="action-primary min-h-12 w-full gap-2" disabled={pending > 0} onClick={() => {
            setResult(null);
            setCameraError(undefined);
            setCameraOpen(true);
          }}>
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinejoin="round">
              <path d="M3 6h4l2-3h6l2 3h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
            Scan dengan kamera
          </button>
          {cameraError && <p role="alert" className="form-error basis-full">{cameraError}</p>}
          <div className="grid min-w-0 flex-1 basis-52 gap-1.5">
            <label htmlFor="scan-id" className="text-sm font-bold">{continuousCamera ? "SKid" : "Nomor nota atau SKid"}</label>
            <input id="scan-id" ref={scanner} autoFocus required maxLength={64} autoComplete="off"
              autoCapitalize="characters" spellCheck={false} onBlur={restoreEmptyFocus}
              className="field-control min-h-12 font-mono" placeholder="SK-000001-001" />
          </div>
          <button type="submit" className="action-secondary min-h-12">Proses scan</button>
          <p className="basis-full text-sm text-muted">Gunakan pemindai USB, atau ketik nomor lalu tekan Enter.</p>
        </form>
      )}
      {pending > 0 && <p role="status" className="mt-4 text-sm font-semibold text-muted">Memproses scan…</p>}
      {result && (
        <section className={`mt-5 rounded-xl border px-4 py-5 sm:px-5 ${appearance[result.status]}`}>
          <div role={result.status === "success" ? "status" : "alert"}>
            <h2 className="text-2xl leading-tight font-bold sm:text-3xl">{result.title}</h2>
            {result.id && <p className="mt-2 text-sm font-semibold wrap-anywhere">
              {result.id}{result.status !== "error" && ` · ${result.customerName}`}
            </p>}
            {result.message && <p className="mt-2">{result.message}</p>}
          </div>
          {result.status === "payment" && (
            <div className="mt-4 grid justify-items-start gap-4">
              <Link href={`/pesanan/${result.orderId}`} className="action-secondary">Buka pembayaran</Link>
              {canOverride && !result.mustPay && <OverrideForm key={result.id} jobId={result.id} onResult={finishOverride} />}
            </div>
          )}
        </section>
      )}
    </>
  );
}

function OverrideForm({ jobId, onResult }: { jobId: string; onResult: (jobId: string, result: ScanResult) => void }) {
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !reason.trim()) return;
    setPending(true);
    setError(null);
    try {
      onResult(jobId, await overridePickup(jobId, reason));
    } catch {
      setError("Sambungan ke server terputus. Coba lagi.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid w-full gap-2 border-t border-amber-300 pt-4">
      <label htmlFor="pickup-override-reason" className="text-sm font-bold">Alasan pengambilan tanpa pelunasan</label>
      <textarea id="pickup-override-reason" className="field-control resize-y" rows={2} maxLength={500} required
        value={reason} onChange={(event) => setReason(event.target.value)} />
      {error && <p role="alert" className="form-error">{error}</p>}
      <div>
        <button type="submit" className="action-primary" disabled={pending || !reason.trim()}>
          {pending ? "Memproses…" : "Izinkan pengambilan"}
        </button>
      </div>
    </form>
  );
}
