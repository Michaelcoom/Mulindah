import { SASH_SLOTS, type SashSlot } from "@/lib/catalog";

export type SashPreviewContent = Partial<Record<SashSlot, { text?: string; image?: string }>>;

const positions: Record<SashSlot, string> = {
  A: "left-[4%] top-[15%] h-[75%] w-[34%]",
  B: "left-[53%] top-[14%] h-[18%] w-[38%] rounded-full",
  C: "left-[52%] top-[33%] h-[13%] w-[40%]",
  D: "left-[52%] top-[46%] h-[20%] w-[40%]",
  E: "left-[52%] top-[66%] h-[15%] w-[40%]",
  F: "left-[52%] top-[81%] h-[11%] w-[40%]",
};

const outline = "polygon(0 12%, 45% 0, 55% 0, 100% 12%, 100% 92%, 79% 100%, 58% 92%, 58% 17%, 42% 17%, 42% 92%, 21% 100%, 0 92%)";

export function SashPreview({ content, placeholders = false, selected, onSelect }: {
  content: SashPreviewContent; placeholders?: boolean; selected?: SashSlot; onSelect?: (slot: SashSlot) => void;
}) {
  return (
    <figure aria-label="Pratinjau selempang" className="mx-auto w-full max-w-64">
      <div className="relative aspect-[4/7]">
        <div className="absolute inset-0 bg-accent" style={{ clipPath: outline }} />
        <div className="absolute inset-[2px] bg-paper" style={{ clipPath: outline }} />
        {SASH_SLOTS.map((slot) => {
          const { text, image } = content[slot] ?? {};
          const className = `absolute flex min-w-0 flex-col items-center justify-center gap-1 overflow-hidden px-1.5 text-center ${positions[slot]}
            ${placeholders ? "border border-dashed border-accent/35" : ""}`;
          const contents = (
            <>
              {image && <img src={image} alt={`Gambar posisi ${slot}`} className={`min-h-0 w-full object-contain ${text ? "max-h-[55%]" : "max-h-full"}`} />}
              {text ? (
                <span className="max-w-full overflow-hidden text-xs leading-tight font-semibold wrap-anywhere whitespace-pre-wrap">{text}</span>
              ) : !image && placeholders && <span className="text-2xl font-bold text-accent/60">{slot}</span>}
            </>
          );
          return onSelect ? (
            <button key={slot} type="button" className={`${className} cursor-pointer hover:bg-surface aria-pressed:bg-surface aria-pressed:border-accent`}
              data-sash-slot={slot} aria-label={`Edit posisi ${slot}`} aria-pressed={slot === selected} onClick={() => onSelect(slot)}>
              {contents}
            </button>
          ) : <div key={slot} data-sash-slot={slot} className={className}>{contents}</div>;
        })}
      </div>
    </figure>
  );
}
