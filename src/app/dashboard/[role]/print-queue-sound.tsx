"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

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

export function PrintQueueSound({ initialCursor }: { initialCursor: number }) {
  const router = useRouter();
  const cursor = useRef(initialCursor);
  const audio = useRef<AudioContext | null>(null);
  const pendingChime = useRef(false);
  const [sound, setSound] = useState<SoundState>("off");
  const [arrivals, setArrivals] = useState(0);

  useEffect(() => () => {
    const context = audio.current;
    audio.current = null;
    if (context) void context.close().catch(() => {});
  }, []);

  useEffect(() => {
    let request: AbortController | null = null;
    let stopped = false;

    async function checkQueue() {
      if (stopped || request) return;
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch(`/api/cetak/arrivals?after=${cursor.current}`, { signal: controller.signal });
        if (response.status === 401 || response.status === 403) {
          stopChecking();
          router.refresh();
          return;
        }
        if (!response.ok) return;
        const result = await response.json() as { cursor: number; count: number };
        if (stopped) return;

        cursor.current = result.cursor;
        if (result.count === 0) return;

        setArrivals((total) => total + result.count);
        router.refresh();
        const context = audio.current;
        if (context?.state === "running") playChime(context);
        else if (context) pendingChime.current = true;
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
      request?.abort();
    }

    return stopChecking;
  }, [router]);

  async function toggleSound() {
    pendingChime.current = false;
    if (sound === "on") {
      const context = audio.current;
      audio.current = null;
      setSound("off");
      if (context) void context.close().catch(() => {});
      return;
    }

    setSound("starting");
    try {
      const context = audio.current ?? new AudioContext();
      audio.current = context;
      await context.resume();
      if (audio.current !== context) return;

      context.onstatechange = () => {
        if (audio.current !== context) return;
        setSound(context.state === "running" ? "on" : "paused");
        if (context.state === "running" && pendingChime.current) {
          pendingChime.current = false;
          playChime(context);
        }
      };
      if (context.state === "running") {
        pendingChime.current = false;
        playChime(context);
        setSound("on");
      } else {
        setSound("paused");
      }
    } catch {
      setSound("paused");
    }
  }

  return (
    <section aria-label="Notifikasi antrean cetak" className="panel mt-5 flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="text-sm">
        <p className="text-muted">Biarkan dasbor terbuka agar suara SK terdengar.</p>
        {sound === "paused" && <p className="text-muted">Ketuk Aktifkan suara SK untuk mencoba lagi.</p>}
        <p role="status" className="font-semibold text-accent">
          {arrivals > 0 && `${arrivals} SK baru masuk sejak dasbor dibuka.`}
        </p>
      </div>
      <button type="button" className="action-secondary" disabled={sound === "starting"} onClick={toggleSound}>
        {sound === "on" ? "Matikan suara SK" : "Aktifkan suara SK"}
      </button>
    </section>
  );
}
