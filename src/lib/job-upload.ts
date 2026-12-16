import type { UploadPreparation } from "@/lib/production-files";
import { JOB_FILE_CONTENT_TYPE, MAX_JOB_FILE_BYTES } from "@/lib/upload-limit";
import type { SashSlot } from "@/lib/catalog";

export type SelectedFile = { file: File; key: string };
export type UploadProgress = { label: string; percent: number };
type UploadTask = { jobId: string; selected: SelectedFile; replaces?: number; slot?: SashSlot };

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

function uploadLocalFile(url: string, { selected: { file, key }, replaces, slot }: UploadTask, progress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", url);
    request.setRequestHeader("Content-Type", JOB_FILE_CONTENT_TYPE);
    request.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    request.setRequestHeader("X-Upload-Key", key);
    if (replaces !== undefined) request.setRequestHeader("X-Replaces-File", String(replaces));
    if (slot) {
      request.setRequestHeader("X-Sash-Slot", slot);
      request.setRequestHeader("X-Image-Type", file.type);
    }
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

async function uploadFile(task: UploadTask, progress: (percent: number) => void) {
  const { jobId, selected, replaces = null, slot } = task;
  const { file, key } = selected;
  const mediaType = slot ? file.type : undefined;
  const url = `/api/sk/${encodeURIComponent(jobId)}/files`;
  const failed = `Unggahan ${file.name} gagal. Coba lagi.`;

  async function requestUpload(action: "prepare" | "complete"): Promise<UploadPreparation> {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, key, name: file.name, size: file.size, replaces, slot, mediaType }),
    }).catch(() => {
      throw new Error(`Sambungan terputus saat mengunggah ${file.name}. Coba lagi.`);
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) throw new Error(result?.error ?? failed);
    return result;
  }

  const prepared = await requestUpload("prepare");
  if ("id" in prepared) {
    progress(100);
    return;
  }
  if (prepared.mode === "local") return uploadLocalFile(url, task, progress);

  if (!prepared.uploaded) {
    const { put } = await import("@vercel/blob/client");
    await put(prepared.pathname, file, {
      access: "private",
      token: prepared.token,
      contentType: mediaType ?? JOB_FILE_CONTENT_TYPE,
      multipart: file.size >= 100 * 1024 * 1024,
      onUploadProgress: ({ percentage }) => progress(Math.round(percentage)),
    }).catch(() => {
      throw new Error(`Pengiriman ${file.name} ke penyimpanan gagal. Coba lagi.`);
    });
  }
  progress(100);
  if (!("id" in await requestUpload("complete"))) throw new Error(failed);
}

export async function uploadJobs(
  tasks: UploadTask[],
  progress: (value: UploadProgress) => void,
) {
  for (const [index, task] of tasks.entries()) {
    const label = `${index + 1}/${tasks.length} · ${task.selected.file.name}`;
    progress({ label, percent: 0 });
    await uploadFile(task, (percent) => progress({ label, percent }));
  }
}
