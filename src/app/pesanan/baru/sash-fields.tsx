"use client";

import { useEffect, useRef, useState } from "react";
import { SASH_HINTS, SASH_IMAGE_TYPES, SASH_SLOTS, isSashImageType, type SashSlot } from "@/lib/catalog";
import { selectUploadFiles, type SelectedFile } from "@/lib/job-upload";
import { SashPreview, type SashPreviewContent } from "@/components/sash-preview";

export type SashImages = Partial<Record<SashSlot, SelectedFile>>;

export function SashFields({ text, images, showPreview, onText, onImage }: {
  text: Partial<Record<SashSlot, string>>; images: SashImages; showPreview: boolean;
  onText: (slot: SashSlot, value: string) => void; onImage: (slot: SashSlot, file: SelectedFile | undefined) => void;
}) {
  const [urls, setUrls] = useState<Partial<Record<SashSlot, string>>>({});
  const [invalidImage, setInvalidImage] = useState<SashSlot | null>(null);
  const [selected, setSelected] = useState<SashSlot>("A");
  const inputs = useRef<Partial<Record<SashSlot, HTMLInputElement>>>({});
  useEffect(() => {
    if (!showPreview) return;
    const current = Object.fromEntries(SASH_SLOTS.flatMap((slot) => {
      const photo = images[slot];
      return photo ? [[slot, URL.createObjectURL(photo.file)]] : [];
    }));
    setUrls(current);
    return () => Object.values(current).forEach(URL.revokeObjectURL);
  }, [images, showPreview]);
  const content: SashPreviewContent = Object.fromEntries(SASH_SLOTS.map((slot) => [slot, { text: text[slot], image: urls[slot] }]));

  return (
    <section className="mt-4 grid gap-4 border-t border-line pt-4" aria-label="Desain selempang">
      <h4 className="font-bold">Desain selempang</h4>
      <div className={showPreview ? "grid min-w-0 items-center gap-4 sm:grid-cols-[minmax(12rem,0.7fr)_minmax(0,1fr)] sm:gap-6" : "min-w-0"}>
        {showPreview && (
          <div className="rounded-lg border border-line bg-canvas p-3">
            <div className="mx-auto max-w-48 sm:max-w-64">
              <SashPreview content={content} placeholders selected={selected} onSelect={(slot) => inputs.current[slot]?.focus()} />
            </div>
          </div>
        )}
        <div className="grid min-w-0 gap-3">
          {SASH_SLOTS.map((slot) => (
            <fieldset key={slot} aria-label={`Posisi ${slot}`} onFocus={() => setSelected(slot)}
              className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <label className="flex min-w-0 items-center gap-2">
                <span className={`grid size-8 shrink-0 place-items-center rounded-lg font-bold ${slot === selected ? "bg-accent text-on-accent" : "bg-surface text-accent"}`}>
                  {slot}
                </span>
                <input ref={(input) => { if (input) inputs.current[slot] = input; else delete inputs.current[slot]; }}
                  className="field-control" aria-label={`Teks posisi ${slot}`} maxLength={160} placeholder={SASH_HINTS[slot]}
                  value={text[slot] ?? ""} onChange={(event) => onText(slot, event.target.value)} />
              </label>
              <label className="action-secondary relative size-11 gap-1.5 overflow-hidden p-0 focus-within:outline-2 focus-within:outline-accent lg:w-auto lg:px-3"
                title={`Gambar posisi ${slot}`}>
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M13 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8M3 17l5-5 4 4 4-4 5 5M19 2v6m-3-3h6" />
                  <circle cx="8" cy="8" r="1.5" />
                </svg>
                <span className="hidden lg:inline">Gambar</span>
                <input type="file" className="absolute inset-0 size-full cursor-pointer opacity-0" aria-label={`Gambar posisi ${slot}`}
                  accept={SASH_IMAGE_TYPES.join(",")} onChange={(event) => {
                    const [image] = selectUploadFiles(event.target.files);
                    event.target.value = "";
                    if (!image) return;
                    if (!isSashImageType(image.file.type)) {
                      setInvalidImage(slot);
                      return;
                    }
                    setInvalidImage(null);
                    onImage(slot, image);
                  }} />
              </label>
              {images[slot] && (
                <div className="col-span-full ml-10 flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate text-muted" title={images[slot].file.name}>{images[slot].file.name}</span>
                  <button type="button" className="shrink-0 cursor-pointer font-semibold text-accent hover:underline"
                    onClick={() => { setInvalidImage(null); onImage(slot, undefined); }}>Hapus gambar</button>
                </div>
              )}
              {invalidImage === slot && <p className="form-error col-span-full" role="alert">Gunakan PNG, JPEG, atau WebP untuk posisi {slot}.</p>}
            </fieldset>
          ))}
        </div>
      </div>
    </section>
  );
}
