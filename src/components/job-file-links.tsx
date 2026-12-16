import type { JobFile } from "@/lib/production";

export function JobFileLink({ file }: { file: JobFile }) {
  return (
    <a href={`/api/sk/${encodeURIComponent(file.jobId)}/files/${file.id}`} download
      className="font-semibold text-accent wrap-anywhere underline decoration-line underline-offset-3 hover:decoration-accent">
      {file.sashSlot ? `${file.sashSlot} · ` : ""}{file.name}
    </a>
  );
}
