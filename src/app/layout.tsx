import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: {
    default: "Vantick — your charts, your alerts, your journal. One app.",
    template: "%s · Vantick",
  },
  description:
    "Vantick is a free charting workspace with alerts, bar replay, market structure, scanner, trade journal, performance analytics, backtesting and chart-aware AI in one app.",
  applicationName: "Vantick",
  authors: [{ name: "Vantick" }],
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
  ],
  width: "device-width",
  initialScale: 1,
};

const themeScript = `(function(){try{var t="dark";var raw=localStorage.getItem("vantick.preferences.v1");if(raw){var parsed=JSON.parse(raw);var s=parsed&&parsed.state&&parsed.state.theme;if(s==="light"||s==="dark"){t=s;}}document.documentElement.setAttribute("data-theme",t);}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" className={`${GeistSans.variable} ${GeistMono.variable} bg-bg`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen bg-bg font-sans text-ink antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
