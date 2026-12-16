import type { Metadata } from "next";
import type { ReactNode } from "react";
import { QueueProvider } from "@/components/queue-sound";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Mulindah | Percetakan", template: "%s | Mulindah" },
  description: "Sistem pesanan, surat kerja, dan nota percetakan.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body className="min-h-screen antialiased"><QueueProvider>{children}</QueueProvider></body>
    </html>
  );
}
