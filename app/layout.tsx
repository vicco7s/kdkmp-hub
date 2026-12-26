import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { getActiveAppTheme } from "@/lib/theme-server";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "KDKMP Hub — Platform Multi-KDKMP",
  description:
    "Platform operasional multi-KDKMP untuk pengelolaan koperasi desa, dokumen Surat Terima Barang (STB) Agrinas, tim desa, dan layanan terpadu.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const activeTheme = await getActiveAppTheme();

  return (
    <html
      lang="id"
      data-theme={activeTheme}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-canvas text-ink">
        {children}
      </body>
    </html>
  );
}
