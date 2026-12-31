import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const title = "Free Promo Video Maker: Turn Your Website Into a Video | NavoNixx";
const description = "Paste your website link and get a short promo video with voice, music and subtitles in about two minutes. Your first video is free to make, without signing up.";
export const metadata: Metadata = { metadataBase: new URL(process.env.APP_URL || "https://promo.navonixx.com"), title, description, alternates: { canonical: "/" }, openGraph: { title, description, url: "/", type: "website", images: ["/sample.jpg"] } };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };
const outfit = localFont({ src: "./fonts/outfit.woff2", weight: "400 700", variable: "--outfit", display: "swap" });
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={outfit.variable}><body className="antialiased">{children}</body></html>;
}
