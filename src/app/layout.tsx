import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { QueueProvider } from "@/components/queue-sound";
import { THEME_COOKIE } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Mulindah | Percetakan", template: "%s | Mulindah" },
  description: "Sistem pesanan, surat kerja, dan nota percetakan.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const dark = (await cookies()).get(THEME_COOKIE)?.value === "dark";
  return (
    <html lang="id" data-theme={dark ? "dark" : undefined}>
      <body className="min-h-screen antialiased"><QueueProvider>{children}</QueueProvider></body>
    </html>
  );
}
