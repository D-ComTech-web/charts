import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: {
    default: "Vantick — AI trading workspace",
    template: "%s · Vantick",
  },
  description:
    "Vantick is an AI-assisted market analysis workspace: multi-chart layouts, market structure, scanner, alerts, trade journal, performance analytics and backtesting in one place.",
  applicationName: "Vantick",
  authors: [{ name: "Vantick" }],
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#070b12" },
    { media: "(prefers-color-scheme: light)", color: "#f2f5f9" },
  ],
  width: "device-width",
  initialScale: 1,
};

const themeScript = `(function(){try{var raw=localStorage.getItem("vantick.preferences.v1");if(raw){var parsed=JSON.parse(raw);var t=parsed&&parsed.state&&parsed.state.theme;if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t);}}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen bg-bg font-sans text-ink">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
