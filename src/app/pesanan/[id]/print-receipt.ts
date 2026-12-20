import { recordReceiptPrint } from "@/app/print-actions";

type PrintRequest = { kind: "nota"; id: string; revision: number } | { kind: "sk"; id: string };

// Print the same 80 mm document as the standalone receipt, without leaving the order.
export async function printReceipt(request: PrintRequest) {
  const { kind, id } = request;
  const revision = request.kind === "nota" ? request.revision : undefined;
  const frame = document.createElement("iframe");
  frame.title = kind === "sk" ? "Cetak SK" : "Cetak nota";
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:400px;height:600px;border:0";
  frame.src = `/${kind}/${encodeURIComponent(id)}/cetak${revision === undefined ? "" : `?rev=${revision}`}`;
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
    if (!view || !qr || qr.alt !== `QR ${id}`) throw new Error();
    if (kind === "nota" && receipt?.dataset.invoiceRevision !== String(revision)) {
      frame.remove();
      return "Nota sudah berubah. Muat ulang sebelum mencetak.";
    }
    await Promise.all([qr.decode(), view.document.fonts.ready]);
    const result = await recordReceiptPrint(kind, id, revision);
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
    if (kind === "sk") return "Cetak SK gagal dimulai. Muat ulang dan coba cetak lagi.";
    return "Nota tersimpan, tetapi cetak gagal dimulai. Muat ulang dan coba cetak lagi.";
  }
}
