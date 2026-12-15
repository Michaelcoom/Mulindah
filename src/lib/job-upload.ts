import { MAX_JOB_FILE_BYTES } from "@/lib/upload-limit";

export type SelectedFile = { file: File; key: string };
export type UploadProgress = { label: string; percent: number };

export function selectUploadFiles(files: FileList | null): SelectedFile[] {
  return Array.from(files ?? [], (file) => ({
    file,
    key: Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) => value.toString(16).padStart(2, "0")).join(""),
  }));
}

export function validateUploadFiles(files: SelectedFile[]) {
  for (const { file } of files) {
    if (file.size > MAX_JOB_FILE_BYTES) throw new Error(`Ukuran ${file.name} melebihi 500 MB.`);
    if (file.size === 0) throw new Error(`File ${file.name} kosong.`);
  }
}

function uploadFile(jobId: string, { file, key }: SelectedFile, replaces: number | null, progress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `/api/sk/${encodeURIComponent(jobId)}/files`);
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    request.setRequestHeader("X-Upload-Key", key);
    if (replaces !== null) request.setRequestHeader("X-Replaces-File", String(replaces));
    request.responseType = "json";
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) progress(Math.round(event.loaded * 100 / event.total));
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300 && typeof request.response?.id === "number") resolve();
      else reject(new Error(request.response?.error ?? `Unggahan ${file.name} gagal. Coba lagi.`));
    };
    request.onerror = () => reject(new Error(`Sambungan terputus saat mengunggah ${file.name}. Coba lagi.`));
    request.send(file);
  });
}

export async function uploadJobs(
  tasks: { jobId: string; selected: SelectedFile; replaces?: number }[],
  progress: (value: UploadProgress) => void,
) {
  for (const [index, task] of tasks.entries()) {
    const label = `${index + 1}/${tasks.length} · ${task.selected.file.name}`;
    progress({ label, percent: 0 });
    await uploadFile(task.jobId, task.selected, task.replaces ?? null, (percent) => progress({ label, percent }));
  }
}
