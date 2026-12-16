"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

const CHECK_INTERVAL_MS = 5000;
const REQUEST_TIMEOUT_MS = 10000;

type SoundState = "off" | "starting" | "on" | "paused";

function playChime(audio: AudioContext) {
  const start = audio.currentTime;
  for (const [index, frequency] of [660, 880].entries()) {
    const at = start + index * 0.15;
    const note = audio.createOscillator();
    const volume = audio.createGain();
    note.frequency.value = frequency;
    volume.gain.setValueAtTime(0.001, at);
    volume.gain.linearRampToValueAtTime(0.24, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.24);
    note.connect(volume).connect(audio.destination);
    note.start(at);
    note.stop(at + 0.25);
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

export function QueueSound({ role, userId, initialCursor, printQueueSize }: {
  role: QueueRole; userId: number; initialCursor?: number; printQueueSize?: number;
}) {
  const router = useRouter();
  const path = usePathname();
  const session = useContext(Session)!;
  const [sound, setSound] = useState<SoundState>("off");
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
        playChime(context);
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
        if (context?.state === "running") playChime(context);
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
          playChime(context);
        }
      };
      if (context.state === "running") {
        queue.pending = false;
        playChime(context);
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
  return (
    <section aria-label="Notifikasi antrean" className="mx-auto max-w-6xl px-4 pt-4 sm:px-8">
      <div className="panel flex items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0 text-sm">
          {dashboard && <p className="text-muted">{sound === "paused" ? "Ketuk lonceng untuk mencoba lagi."
            : sound === "off" ? "Ketuk lonceng untuk mengaktifkan suara SK."
            : "Biarkan Mulindah terbuka agar suara SK terdengar."}</p>}
          <p role="status" className="font-semibold text-accent">
            {arrival && <Link className="underline" href={arrival.orderId ? `/pesanan/${arrival.orderId}` : `/dashboard/${role}`}>
              {arrival.count} {messages[role]}
            </Link>}
          </p>
        </div>
        <button type="button" className={`${sound === "on" ? "action-primary" : "action-secondary"} size-11 shrink-0 p-0`}
          aria-label={soundLabel} title={soundLabel} disabled={sound === "starting"} onClick={toggleSound}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {sound === "on" ? (
              <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 8H4c0-2 2-3 2-8ZM2.5 9a9.5 9.5 0 0 1 2.7-6.5M21.5 9a9.5 9.5 0 0 0-2.7-6.5" />
            ) : (
              <path d="M3 3l18 18M9 3.8A6 6 0 0 1 18 9c0 2.5.5 4 1 5M6.4 6.4A6 6 0 0 0 6 9c0 5-2 6-2 8h13" />
            )}
            <path d="M10 20a2.3 2.3 0 0 0 4 0" />
          </svg>
        </button>
      </div>
    </section>
  );
}
