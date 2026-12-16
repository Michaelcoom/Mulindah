"use client";

import { useEffect, useState } from "react";
import { SASH_HINTS, SASH_IMAGE_TYPES, SASH_SLOTS, isSashImageType, type SashSlot } from "@/lib/catalog";
import { selectUploadFiles, type SelectedFile } from "@/lib/job-upload";
import { SashPreview, type SashPreviewContent } from "@/components/sash-preview";

export type SashImages = Partial<Record<SashSlot, SelectedFile>>;

export function SashFields({ text, images, onText, onImage }: {
  text: Partial<Record<SashSlot, string>>; images: SashImages;
  onText: (slot: SashSlot, value: string) => void; onImage: (slot: SashSlot, file: SelectedFile | undefined) => void;
}) {
  const [urls, setUrls] = useState<Partial<Record<SashSlot, string>>>({});
  const [error, setError] = useState("");
  const [slot, setSlot] = useState<SashSlot>("A");
  useEffect(() => {
    const current = Object.fromEntries(SASH_SLOTS.flatMap((slot) => {
      const photo = images[slot];
      return photo ? [[slot, URL.createObjectURL(photo.file)]] : [];
    }));
    setUrls(current);
    return () => Object.values(current).forEach(URL.revokeObjectURL);
  }, [images]);
  const content: SashPreviewContent = Object.fromEntries(SASH_SLOTS.map((slot) => [slot, { text: text[slot], image: urls[slot] }]));

  return (
    <section className="mt-4 grid gap-4 border-t border-line pt-4" aria-label="Desain selempang">
      <h4 className="font-bold">Desain selempang</h4>
      <div className="grid items-center gap-4 sm:grid-cols-[minmax(12rem,0.8fr)_minmax(0,1fr)]">
        <div className="rounded-lg border border-line bg-canvas p-3">
          <SashPreview content={content} placeholders selected={slot} onSelect={(next) => { setSlot(next); setError(""); }} />
        </div>
        <div className="grid min-w-0 gap-3">
          <fieldset key={slot} className="grid min-w-0 gap-2 rounded-lg border border-line p-2.5" aria-label={`Posisi ${slot}`}>
            <legend className="px-1 text-sm font-bold">Posisi {slot}</legend>
            <input className="field-control" aria-label={`Teks posisi ${slot}`} maxLength={160} placeholder={SASH_HINTS[slot]}
              value={text[slot] ?? ""} onChange={(event) => onText(slot, event.target.value)} />
            <input type="file" className="file-control" aria-label={`Gambar posisi ${slot}`} accept={SASH_IMAGE_TYPES.join(",")}
              onChange={(event) => {
                const [image] = selectUploadFiles(event.target.files);
                event.target.value = "";
                if (!image) return;
                if (!isSashImageType(image.file.type)) {
                  setError(`Gunakan PNG, JPEG, atau WebP untuk posisi ${slot}.`);
                  return;
                }
                setError("");
                onImage(slot, image);
              }} />
            {images[slot] && (
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 break-all text-muted">{images[slot].file.name}</span>
                <button type="button" className="shrink-0 font-semibold text-accent hover:underline"
                  onClick={() => { setError(""); onImage(slot, undefined); }}>Hapus gambar</button>
              </div>
            )}
          </fieldset>
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
      </div>
    </section>
  );
}
