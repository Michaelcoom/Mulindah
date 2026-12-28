import type { quoteItem } from "@/lib/item-price";
import { formatRupiah } from "@/lib/order-values";

export function ItemPrice({ quote }: { quote: ReturnType<typeof quoteItem> }) {
  return (
    <div aria-live="polite" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2 text-sm tabular-nums">
      {quote ? <>
        <span>Harga · {quote.units}{quote.perWidth && " bentang"} × {formatRupiah(quote.units === 1 ? quote.total : quote.unitPrice)}</span>
        <strong className="text-base">{formatRupiah(quote.total)}</strong>
      </> : <span className="text-muted">Harga muncul setelah isian lengkap. Jika tetap kosong, Kasir mengisinya saat membuat nota.</span>}
    </div>
  );
}
