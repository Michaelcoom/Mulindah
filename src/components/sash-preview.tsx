"use client";

import { useLayoutEffect, useRef } from "react";
import { SASH_SLOTS, type SashSlot } from "@/lib/catalog";

export type SashPreviewContent = Partial<Record<SashSlot, { text?: string; image?: string }>>;

function SashText({ text, vertical }: { text: string; vertical: boolean }) {
  const box = useRef<HTMLSpanElement>(null);
  const lettering = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const area = box.current!;
    const label = lettering.current!;

    function fit() {
      if (!area.clientWidth || !area.clientHeight) return;
      function fits(size: number) {
        label.style.fontSize = `${size}px`;
        return label.scrollHeight <= area.clientHeight && label.scrollWidth <= area.clientWidth;
      }
      // Prefer a single line for names and whole words for the shorter sections.
      label.style.whiteSpace = vertical ? "nowrap" : "pre-wrap";
      label.style.overflowWrap = "normal";
      if (vertical && !fits(12)) label.style.whiteSpace = "pre-wrap";
      if (!fits(9)) label.style.overflowWrap = "anywhere";
      let small = 3;
      let large = vertical ? 26 : 15;
      while (small < large) {
        const mid = Math.ceil((small + large) / 2);
        if (fits(mid)) small = mid;
        else large = mid - 1;
      }
      label.style.fontSize = `${small}px`;
    }

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(area);
    return () => observer.disconnect();
  }, [text, vertical]);

  return (
    <span ref={box} className="flex min-h-0 w-full flex-1 items-center justify-center">
      <span ref={lettering} className="max-h-full max-w-full text-center leading-tight font-semibold"
        style={vertical ? { writingMode: "vertical-rl", textOrientation: "sideways" } : undefined}>
        {text}
      </span>
    </span>
  );
}

export function SashPreview({ content, placeholders = false, selected, onSelect }: {
  content: SashPreviewContent; placeholders?: boolean; selected?: SashSlot; onSelect?: (slot: SashSlot) => void;
}) {
  return (
    <figure aria-label="Pratinjau selempang" className="always-light mx-auto w-full max-w-64">
      <div className="relative aspect-[4/7]">
        <svg aria-hidden="true" viewBox="0 0 400 700" className="absolute inset-0 size-full overflow-visible fill-paper stroke-accent">
          <path d="M0 84 180 0H220L400 84V644L316 700 232 644V96H168V644L84 700 0 644Z"
            strokeLinejoin="round" vectorEffect="non-scaling-stroke" strokeWidth="2" />
        </svg>
        <div className="absolute inset-x-[4%] top-[15%] bottom-[10%] grid grid-cols-[37%_37%] grid-rows-[24%_17%_25%_18%_16%] justify-between">
          {SASH_SLOTS.map((slot) => {
            const { text, image } = content[slot] ?? {};
            const className = `flex min-h-0 min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden p-1
              ${slot === "B" && !text && !image ? "rounded-full" : "rounded-md"}
              ${slot === "A" ? "row-span-full" : "col-start-2"} ${placeholders ? "border border-dashed border-accent/35" : ""}`;
            const contents = (
              <>
                {image && <img src={image} alt={`Gambar posisi ${slot}`} className={`min-h-0 w-full object-contain ${text ? "h-2/5" : "h-full"}`} />}
                {text && <SashText text={text} vertical={slot === "A"} />}
                {!text && !image && placeholders && <span className="text-xl font-bold text-accent/60">{slot}</span>}
              </>
            );
            return onSelect ? (
              <button key={slot} type="button" className={`${className} cursor-pointer hover:bg-surface aria-pressed:border-accent aria-pressed:bg-surface`}
                data-sash-slot={slot} aria-label={`Edit posisi ${slot}`} aria-pressed={slot === selected} onClick={() => onSelect(slot)}>
                {contents}
              </button>
            ) : <div key={slot} data-sash-slot={slot} className={className}>{contents}</div>;
          })}
        </div>
      </div>
    </figure>
  );
}
