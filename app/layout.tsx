import type { Metadata, Viewport } from "next";
import { Source_Sans_3, Source_Serif_4 } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";
import { SKY, SPLASH } from "@/lib/theme";

const sans = Source_Sans_3({ subsets: ["latin"], variable: "--font-sans" });
const serif = Source_Serif_4({ subsets: ["latin"], variable: "--font-display", axes: ["opsz"] });

export const metadata: Metadata = {
  title: "Dayrise",
  description: "Daily board, habits and goals in one calm planner.",
  applicationName: "Dayrise",
  appleWebApp: { capable: true, title: "Dayrise", statusBarStyle: "black-translucent", startupImage: SPLASH },
  other: { "apple-mobile-web-app-capable": "yes" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icon-192.png", sizes: "192x192" }], apple: "/apple-touch-icon.png" },
  openGraph: { type: "website", siteName: "Dayrise", title: "Dayrise", description: "Daily board, habits and goals in one calm planner." },
  twitter: { card: "summary_large_image" },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: SKY.light }, { media: "(prefers-color-scheme: dark)", color: SKY.dark }],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable}`} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
