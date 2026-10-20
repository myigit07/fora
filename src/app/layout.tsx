import type { Metadata } from "next";
// Yazı tipleri npm paketlerinden (fontsource, OFL-1.1) — build internetten font
// indirmez (Railway build'inde Google Fonts yanıtına bağlı Turbopack hatası yaşandı).
// Alt küme/ağırlık seti eski next/font/google çıktısıyla aynı; değişkenler fonts.css'te.
// FORA Design System (2026 göç): metin ailesi — Inter (variable, latin-ext Türkçe dahil).
import "@fontsource-variable/inter/wght.css";
// PARASAL değerler için IBM Plex Mono (§2.1 "para fontu"); Kiril + latin-ext (TR/Rusça).
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
// LEGACY font — SADECE /login ve /hakkinda pixel-identical kalsın diye (.legacy-theme).
import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/plus-jakarta-sans/800.css";
import "./fonts.css";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { getCspNonce } from "@/lib/csp-nonce";
import { ZodJitless } from "@/components/zod-jitless";

export const metadata: Metadata = {
  title: "FORA",
  description: "Gayrimenkul geliştirici finans portalı",
  // Uygulama asla indekslenmez (ayrıca robots.ts + X-Robots-Tag başlığı).
  robots: { index: false, follow: false },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.png", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
  },
};

// No-flash tema scripti: paint'ten önce localStorage('fora-theme') tercihini uygular.
// LIGHT-first: varsayılan 'light'. Toggle yalnız app shell'de; /login & /hakkinda kendi
// .legacy-theme scope'larıyla html.dark'tan bağımsız olarak eski görünümü korur.
const themeScript = `(function(){try{var t=localStorage.getItem('fora-theme')||'light';var c=document.documentElement.classList;if(t==='dark')c.add('dark');else c.remove('dark');}catch(e){}})();`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="tr"
      suppressHydrationWarning
      className="font-sans"
    >
      <head>
        <script nonce={await getCspNonce()} dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="antialiased">
        <ZodJitless />
        {children}
        <Toaster richColors position="top-center" />
      </body>
    </html>
  );
}
