import { recordReceiptPrint } from "@/app/print-actions";

// Print the same 80 mm document as the standalone receipt, without leaving the order.
export async function printInvoice({ id, revision }: { id: string; revision: number }) {
  const frame = document.createElement("iframe");
  frame.title = "Cetak nota";
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:400px;height:600px;border:0";
  frame.src = `/nota/${encodeURIComponent(id)}/cetak?rev=${revision}`;
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(reject, 30000);
      frame.onload = () => {
        window.clearTimeout(timer);
        resolve();
      };
      document.body.appendChild(frame);
    });
    const view = frame.contentWindow;
    const receipt = view?.document.querySelector<HTMLElement>("[data-invoice-revision]");
    const qr = view?.document.querySelector<HTMLImageElement>(".receipt-qr img");
    if (!view || !qr) throw new Error();
    if (receipt?.dataset.invoiceRevision !== String(revision)) {
      frame.remove();
      return "Nota sudah berubah. Muat ulang sebelum mencetak.";
    }
    await Promise.all([qr.decode(), view.document.fonts.ready]);
    const result = await recordReceiptPrint("nota", id, revision);
    if (result.error) {
      frame.remove();
      return result.error;
    }
    view.addEventListener("afterprint", () => frame.remove(), { once: true });
    view.print();
    // Some browsers omit afterprint when printing is cancelled.
    window.setTimeout(() => frame.remove(), 60000);
    return null;
  } catch {
    frame.remove();
    return "Nota tersimpan, tetapi cetak gagal dimulai. Muat ulang dan coba cetak lagi.";
  }
}
