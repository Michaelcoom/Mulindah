"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

// Turso bills every row read, so each open dashboard checks sparingly.
const CHECK_INTERVAL_MS = 20000;
const REQUEST_TIMEOUT_MS = 10000;

type SoundState = "off" | "starting" | "on" | "paused";

let cetakAlarm: Promise<AudioBuffer> | undefined;
let playingAlarm: AudioBufferSourceNode | undefined;

async function loadCetakAlarm(audio: AudioContext) {
  const response = await fetch("/mixkit-slot-machine-payout-alarm-1996.wav", { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Alarm tidak tersedia.");
  return audio.decodeAudioData(await response.arrayBuffer());
}

async function playChime(audio: AudioContext, role: QueueRole, preview = false) {
  if (role === "cetak") {
    try {
      const buffer = await (cetakAlarm ??= loadCetakAlarm(audio));
      if (audio.state !== "running") return;
      // New SKs can arrive before the previous alarm has finished.
      playingAlarm?.stop();
      const source = audio.createBufferSource();
      source.buffer = buffer;
      const gain = audio.createGain();
      source.connect(gain).connect(audio.destination);
      const start = audio.currentTime;
      if (preview) {
        gain.gain.setValueAtTime(1, start + 0.9);
        gain.gain.linearRampToValueAtTime(0, start + 1);
      }
      source.start(start, 0, preview ? 1 : buffer.duration);
      playingAlarm = source;
      source.onended = () => {
        if (playingAlarm === source) playingAlarm = undefined;
      };
      return;
    } catch {
      // Keep the generated alarm available if the WAV cannot load or decode.
      cetakAlarm = undefined;
      if (audio.state !== "running") return;
    }
  }

  const start = audio.currentTime;
  const alarm = role === "cetak";
  const frequencies = alarm ? [880, 1320, 880, 1320, 880, 1320, 880, 1320] : [660, 880, 1100];
  const duration = alarm ? 0.32 : 0.23;
  for (const [index, frequency] of frequencies.entries()) {
    if (preview && index >= 2) break;
    const at = start + index * (duration + 0.035);
    const note = audio.createOscillator();
    const volume = audio.createGain();
    note.frequency.value = frequency;
    const peak = alarm ? 0.9 : 0.55;
    volume.gain.setValueAtTime(0.001, at);
    volume.gain.linearRampToValueAtTime(peak, at + 0.02);
    volume.gain.setValueAtTime(peak, at + (alarm ? 0.26 : 0.09));
    volume.gain.exponentialRampToValueAtTime(0.001, at + duration);
    note.connect(volume).connect(audio.destination);
    note.start(at);
    note.stop(at + duration);
  }
}

type QueueRole = "kasir" | "designer" | "cetak";
type QueueSession = { key: string; cursor: number; audio: AudioContext | null; pending: boolean };
const Session = createContext<RefObject<QueueSession | null> | null>(null);

// Keep the unlocked audio context and cursor during in-app navigation.
export function QueueProvider({ children }: { children: ReactNode }) {
  const session = useRef<QueueSession | null>(null);
  const path = usePathname();
  useEffect(() => {
    if (path !== "/login") return;
    void session.current?.audio?.close().catch(() => {});
    session.current = null;
  }, [path]);
  return <Session.Provider value={session}>{children}</Session.Provider>;
}

const messages = {
  kasir: "pesanan baru. Buat nota",
  designer: "pesanan disetujui. Lihat pesanan",
  cetak: "SK baru masuk ke antrean cetak",
};

async function notifyStaff(role: QueueRole, count: number, orderId: number | null) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const url = orderId ? `/pesanan/${orderId}` : `/dashboard/${role}`;
  const options = { body: `${count} ${messages[role]}`, tag: `mulindah-${role}`, data: { url } };
  if ("serviceWorker" in navigator) {
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification("Mulindah", options);
  } else {
    const notification = new Notification("Mulindah", options);
    notification.onclick = () => { window.focus(); window.location.assign(url); notification.close(); };
  }
}

export function QueueSound({ role, userId, initialCursor, printQueueSize }: {
  role: QueueRole; userId: number; initialCursor?: number; printQueueSize?: number;
}) {
  const router = useRouter();
  const path = usePathname();
  const session = useContext(Session)!;
  const [sound, setSound] = useState<SoundState>("off");
  const [notificationHint, setNotificationHint] = useState("");
  const [arrival, setArrival] = useState<{ count: number; orderId: number | null } | null>(null);
  const dashboard = initialCursor !== undefined;

  useEffect(() => {
    const key = role + "-" + userId;
    if (session.current?.key !== key) {
      void session.current?.audio?.close().catch(() => {});
      session.current = null;
    }
    if (!session.current && initialCursor !== undefined) {
      session.current = { key, cursor: initialCursor, audio: null, pending: false };
    }
    if (!session.current || (!dashboard && !session.current.audio)) return;
    const queue = session.current;

    function watchAudio() {
      const context = queue.audio;
      if (!context) return;
      setSound(context.state === "running" ? "on" : "paused");
      if (context.state === "running" && queue.pending) {
        queue.pending = false;
        playChime(context, role);
      }
    }
    if (queue.audio) {
      queue.audio.onstatechange = watchAudio;
      watchAudio();
    }
    let request: AbortController | null = null;
    let stopped = false;

    async function checkQueue() {
      if (stopped || request) return;
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch(`/api/queue/arrivals?after=${queue.cursor}`, { signal: controller.signal });
        if (response.status === 401 || response.status === 403) {
          stopChecking();
          router.refresh();
          return;
        }
        if (!response.ok) return;
        const result = await response.json() as {
          cursor: number; count: number; orderId: number | null; queueSize?: number; completed?: number;
        };
        if (stopped) return;

        queue.cursor = result.cursor;
        if (result.count === 0) {
          const queueChanged = printQueueSize !== undefined && result.queueSize !== undefined && result.queueSize !== printQueueSize;
          if (dashboard && (queueChanged || result.completed)) router.refresh();
          return;
        }

        setArrival({ count: result.count, orderId: result.orderId });
        if (dashboard || path === "/pesanan" || (role === "designer" && /^\/pesanan\/\d+$/.test(path))) router.refresh();
        const context = queue.audio;
        if (context) void notifyStaff(role, result.count, result.orderId).catch(() => setNotificationHint("Notifikasi perangkat tidak tersedia."));
        if (context?.state === "running") playChime(context, role);
        else if (context) queue.pending = true;
      } catch {
        // The next check retries if the shop server is temporarily unreachable.
      } finally {
        window.clearTimeout(timeout);
        request = null;
      }
    }

    function checkOnReturn() {
      if (!document.hidden) void checkQueue();
    }

    const interval = window.setInterval(checkQueue, CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", checkOnReturn);
    void checkQueue();

    function stopChecking() {
      stopped = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", checkOnReturn);
      if (queue.audio) queue.audio.onstatechange = null;
      request?.abort();
    }

    return stopChecking;
  }, [router, userId, session, role, dashboard, initialCursor, path, printQueueSize]);

  async function toggleSound() {
    const queue = session.current;
    if (!queue) return;
    queue.pending = false;
    if (sound === "on") {
      setArrival(null);
      const context = queue.audio;
      queue.audio = null;
      setSound("off");
      if (context) void context.close().catch(() => {});
      return;
    }

    setSound("starting");
    setNotificationHint("");
    if ("Notification" in window) {
      void Notification.requestPermission().then(async (permission) => {
        if (permission !== "granted") {
          setNotificationHint("Izinkan notifikasi di pengaturan situs untuk menerima pemberitahuan.");
        } else if ("serviceWorker" in navigator) {
          await navigator.serviceWorker.register("/notifications.js");
        }
      }).catch(() => setNotificationHint("Notifikasi perangkat tidak tersedia."));
    } else {
      setNotificationHint("Browser ini tidak mendukung notifikasi perangkat.");
    }
    try {
      const context = queue.audio ?? new AudioContext();
      queue.audio = context;
      await context.resume();
      if (queue.audio !== context) return;

      context.onstatechange = () => {
        if (queue.audio !== context) return;
        setSound(context.state === "running" ? "on" : "paused");
        if (context.state === "running" && queue.pending) {
          queue.pending = false;
          playChime(context, role);
        }
      };
      if (context.state === "running") {
        queue.pending = false;
        playChime(context, role, true);
        setSound("on");
      } else {
        setSound("paused");
      }
    } catch {
      setSound("paused");
    }
  }

  if (!dashboard && !arrival) return null;
  const soundLabel = sound === "on" ? "Matikan suara SK" : "Aktifkan suara SK";
  const hint = sound === "paused" ? "Suara tertahan. Ketuk lonceng untuk mencoba lagi." : sound === "on" ? notificationHint : "";
  return (
    <section aria-label="Notifikasi antrean" className="shrink-0">
      <button type="button" className={`${sound === "on" ? "chip" : "action-primary"} min-h-10 gap-2 px-3 py-0`}
        aria-label={soundLabel} title={sound === "on" ? "Biarkan Mulindah terbuka agar suara SK terdengar." : soundLabel}
        disabled={sound === "starting"} onClick={toggleSound}>
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {sound === "on" ? (
            <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 8H4c0-2 2-3 2-8ZM2.5 9a9.5 9.5 0 0 1 2.7-6.5M21.5 9a9.5 9.5 0 0 0-2.7-6.5" />
          ) : (
            <path d="M3 3l18 18M9 3.8A6 6 0 0 1 18 9c0 2.5.5 4 1 5M6.4 6.4A6 6 0 0 0 6 9c0 5-2 6-2 8h13" />
          )}
          <path d="M10 20a2.3 2.3 0 0 0 4 0" />
        </svg>
        <span className="hidden lg:inline">{sound === "on" ? "Suara aktif" : "Aktifkan suara"}</span>
      </button>
      <div className="pointer-events-none fixed inset-x-4 bottom-4 z-40 grid justify-items-end gap-2">
        {hint && <p className="glass-card text-muted">{hint}</p>}
        <div role="status">
          {arrival && <div className="glass-card flex items-center gap-3">
            <Link className="font-semibold text-accent underline" href={arrival.orderId ? `/pesanan/${arrival.orderId}` : `/dashboard/${role}`}>
              {arrival.count} {messages[role]}
            </Link>
            <button type="button" aria-label="Tutup pemberitahuan" onClick={() => setArrival(null)}
              className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-lg hover:bg-surface">×</button>
          </div>}
        </div>
      </div>
    </section>
  );
}
