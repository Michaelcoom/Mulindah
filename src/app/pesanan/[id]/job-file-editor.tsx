"use client";

import { useActionState, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { JobFileLink } from "@/components/job-file-links";
import { StatusBadge } from "@/components/status-badge";
import { FileUploadProgress } from "@/components/upload-progress";
import { selectUploadFiles, uploadJobs, validateUploadFiles, type SelectedFile, type UploadProgress } from "@/lib/job-upload";
import type { JobFile } from "@/lib/production";
import { completeDesign } from "./design-actions";

export function JobFileEditor({ jobId, files, requiresDesign, photo, restriction }: {
  jobId: string; files: JobFile[]; requiresDesign: boolean; photo: boolean; restriction: string | null;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const uploading = useRef(false);
  const [busy, setBusy] = useState(false);
  const [replacing, setReplacing] = useState<JobFile | null>(null);
  const [selected, setSelected] = useState<SelectedFile[]>([]);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canUpload = restriction === null;
  const showPicker = canUpload && (replacing !== null || !requiresDesign || files.length === 0);
  const fieldId = `production-file-${jobId}`;
  const title = requiresDesign ? "File desain" : photo ? "File foto" : "File cetak";

  function chooseReplacement(file: JobFile | null) {
    setReplacing(file);
    setSelected([]);
    setError(null);
    if (input.current) input.current.value = "";
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected.length || uploading.current) return;
    uploading.current = true;
    setBusy(true);
    setError(null);
    try {
      validateUploadFiles(selected);
      await uploadJobs(selected.map((file) => ({ jobId, selected: file, replaces: replacing?.id })), setProgress);
      chooseReplacement(null);
      router.refresh();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      uploading.current = false;
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <div className="grid gap-3 border-t border-line pt-3">
      <h4 className="text-sm font-bold">{title}{!requiresDesign && " (opsional)"}</h4>
      {files.length ? (
        <ul className="grid gap-1 text-sm">
          {files.map((file) => (
            <li key={file.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <JobFileLink file={file} />
              {canUpload && (
                <button type="button" className="cursor-pointer rounded px-2 py-1 font-semibold text-accent hover:underline disabled:opacity-50"
                  disabled={busy} aria-label={`Ganti file ${file.name}`} onClick={() => chooseReplacement(file)}>Ganti file</button>
              )}
            </li>
          ))}
        </ul>
      ) : <div><StatusBadge label={photo ? "Tanpa file foto" : "File belum ada"}
        tone={requiresDesign ? "warning" : "neutral"} /></div>}
      {restriction && requiresDesign && files.length === 0 && <p className="text-sm text-muted">{restriction}</p>}
      {showPicker && (
        <form onSubmit={upload} className="grid gap-2">
          {replacing && <label htmlFor={fieldId} className="text-sm font-semibold wrap-anywhere">Ganti {replacing.name}</label>}
          <input id={fieldId} ref={input} type="file" multiple={!requiresDesign && !replacing} className="file-control"
            aria-label={replacing ? `File pengganti ${replacing.name}` : `Pilih ${title.toLowerCase()}`}
            disabled={busy} onChange={(event) => {
              setSelected(selectUploadFiles(event.target.files));
              setError(null);
            }} />
          {progress && <FileUploadProgress value={progress} />}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="action-secondary" disabled={busy || !selected.length}>
              {busy ? "Mengunggah…" : replacing ? "Simpan pengganti" : "Unggah file"}
            </button>
            {replacing && <button type="button" className="action-secondary" disabled={busy} onClick={() => chooseReplacement(null)}>Batal</button>}
          </div>
        </form>
      )}
      {error && <p role="alert" className="form-error">{error}</p>}
      {requiresDesign && canUpload && <CompleteDesign jobId={jobId} disabled={busy || !files.length} />}
    </div>
  );
}

function CompleteDesign({ jobId, disabled }: { jobId: string; disabled: boolean }) {
  const [state, action, pending] = useActionState(completeDesign.bind(null, jobId), { error: null });
  return (
    <form action={action} className="grid justify-items-start gap-2">
      <button type="submit" className="action-primary" disabled={disabled || pending}>
        {pending ? "Memindahkan…" : "Tandai desain selesai"}
      </button>
      {state.error && <p role="alert" className="form-error">{state.error}</p>}
    </form>
  );
}
