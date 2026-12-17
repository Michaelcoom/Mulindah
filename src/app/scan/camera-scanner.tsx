"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { isInvoiceId, isJobId } from "@/lib/order-values";

function cameraError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") return "Izinkan akses kamera di pengaturan situs, lalu coba lagi.";
    if (error.name === "NotFoundError") return "Kamera tidak ditemukan. Gunakan pemindai USB atau ketik SKid.";
    if (error.name === "NotReadableError") return "Kamera sedang digunakan. Tutup aplikasi kamera lain, lalu coba lagi.";
  }
  return "Kamera gagal dibuka. Coba lagi atau ketik SKid.";
}

export function CameraScanner({ onScan, onClose }: {
  onScan: (code: string) => Promise<void>;
  onClose: (error?: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const lastCode = useRef("");
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [canSwitch, setCanSwitch] = useState(false);
  const [ready, setReady] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const submit = useEffectEvent(onScan);
  const close = useEffectEvent(onClose);

  useEffect(() => {
    const player = video.current!;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    let stopped = false;

    function stop() {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      player.srcObject = null;
    }

    function endCamera(message?: string) {
      if (stopped) return;
      stop();
      close(message);
    }

    function handleVisibility() {
      if (document.hidden) endCamera();
    }

    async function start() {
      if (!window.isSecureContext) return endCamera("Buka Mulindah melalui HTTPS untuk menggunakan kamera.");
      if (!navigator.mediaDevices?.getUserMedia) return endCamera("Browser ini tidak mendukung kamera. Gunakan pemindai USB atau ketik SKid.");

      const camera = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (stopped) {
        camera.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = camera;
      camera.getVideoTracks()[0].onended = () => endCamera("Kamera terputus. Buka kamera lagi untuk melanjutkan.");
      player.srcObject = camera;
      const [{ default: decode }] = await Promise.all([import("jsqr"), player.play()]);
      if (stopped) return;
      setReady(true);
      void navigator.mediaDevices.enumerateDevices?.().then((devices) => {
        if (!stopped) setCanSwitch(devices.filter((device) => device.kind === "videoinput").length > 1);
      }).catch(() => {});

      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 480;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return endCamera("Pemindaian kamera tidak tersedia di browser ini.");

      const scanFrame = async () => {
        if (stopped) return;
        const { videoWidth, videoHeight } = player;
        const side = Math.min(videoWidth, videoHeight);
        if (side && player.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          // Match the centered square shown in the camera preview.
          context.drawImage(player, (videoWidth - side) / 2, (videoHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
          const frame = context.getImageData(0, 0, canvas.width, canvas.height);
          const code = decode(frame.data, frame.width, frame.height, { inversionAttempts: "dontInvert" })?.data.trim().toUpperCase();
          const valid = code && (isJobId(code) || isInvoiceId(code));
          setInvalid(Boolean(code && !valid));
          if (valid && code !== lastCode.current) {
            lastCode.current = code;
            await submit(code);
          }
        }
        if (!stopped) timer = window.setTimeout(() => void scanFrame().catch(fail), 200);
      };
      await scanFrame();
    }

    function fail(error: unknown) {
      endCamera(cameraError(error));
    }

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", stop);
    void start().catch(fail);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [facing]);

  return (
    <section aria-label="Pemindai kamera" className="panel mt-5 grid justify-items-center gap-3 p-4">
      <div className="relative aspect-square w-full max-w-[min(40svh,22rem)] overflow-hidden rounded-xl bg-stone-900">
        <video ref={video} muted playsInline aria-label="Pratinjau kamera" className="size-full object-cover" />
        <div aria-hidden="true" className="absolute inset-[10%] rounded-xl border-2 border-white/90 shadow-[0_0_0_100vmax_#0004]" />
      </div>
      <p role="status" className="text-center text-sm font-semibold">
        {!ready ? "Membuka kamera…" : invalid ? "Kode tidak dikenali. Gunakan QR pada SK." : "Arahkan QR pada SK ke dalam kotak."}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {canSwitch && (
          <button type="button" className="action-secondary" disabled={!ready} onClick={() => {
            setReady(false);
            setFacing(facing === "environment" ? "user" : "environment");
          }}>Ganti kamera</button>
        )}
        <button type="button" className="action-secondary" onClick={() => onClose()}>Tutup kamera</button>
      </div>
    </section>
  );
}
