import type { UploadProgress } from "@/lib/job-upload";

export function FileUploadProgress({ value }: { value: UploadProgress }) {
  return (
    <div className="grid gap-1.5" role="status">
      <p className="wrap-anywhere text-sm text-muted">Mengunggah {value.label} ({value.percent}%)</p>
      <progress aria-label="Progres unggahan" className="h-2 w-full accent-accent" max={100} value={value.percent} />
    </div>
  );
}
