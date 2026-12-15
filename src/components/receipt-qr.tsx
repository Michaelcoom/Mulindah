import "server-only";

import QRCode from "qrcode";

export async function ReceiptQr({ jobId, showId = false }: { jobId: string; showId?: boolean }) {
  const src = await QRCode.toDataURL(jobId, { margin: 4, scale: 8, errorCorrectionLevel: "M" });

  return (
    <figure className="receipt-qr">
      <img src={src} alt={`QR ${jobId}`} />
      {showId && <figcaption>{jobId}</figcaption>}
    </figure>
  );
}
