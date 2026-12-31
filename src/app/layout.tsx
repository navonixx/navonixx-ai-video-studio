import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

export const metadata: Metadata = { title: "Navonixx AI Video Studio", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };
const outfit = localFont({ src: "./fonts/outfit.woff2", weight: "400 700", variable: "--outfit", display: "swap" });
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={outfit.variable}><body className="antialiased">{children}</body></html>;
}
