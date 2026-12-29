import { missingInputs, quoteItem } from "@/lib/item-price";
import { formatRupiah } from "@/lib/order-values";
import type { ProductType } from "@/lib/orders";

export function ItemPrice({ product, input }: { product: ProductType; input: Parameters<typeof quoteItem>[1] }) {
  const quote = quoteItem(product, input);
  const missing = quote ? [] : missingInputs(product, input);
  return (
    <div aria-live="polite" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2 text-sm tabular-nums">
      {quote ? <>
        <span>Harga · {quote.units}{quote.perWidth && " bentang"} × {formatRupiah(quote.units === 1 ? quote.total : quote.unitPrice)}</span>
        <strong className="text-base">{formatRupiah(quote.total)}</strong>
      </> : <span className="text-muted">
        {missing.length ? `Lengkapi untuk melihat harga: ${missing.join(", ")}.`
          : "Belum ada harga standar untuk pilihan ini. Kasir mengisinya saat membuat nota."}
      </span>}
    </div>
  );
}
