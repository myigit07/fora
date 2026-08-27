import type { Metadata } from "next";
import { Inter, IBM_Plex_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { Toaster } from "@/components/ui/sonner";

// FORA Design System (2026 göç): metin ailesi — Inter (variable). latin-ext Türkçe için şart.
const inter = Inter({
  subsets: ["latin", "latin-ext"],
  variable: "--font-sans",
  display: "swap",
});

// PARASAL değerler için IBM Plex Mono (§2.1 "para fontu"). Sabit genişlikli rakamlar
// tutar sütunlarını hizalar; Kiril + latin-ext (TR/Rusça). SADECE .font-money ile bağlanır.
const plexMono = IBM_Plex_Mono({
  subsets: ["latin", "latin-ext", "cyrillic"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

// LEGACY font — SADECE /login ve /hakkinda pixel-identical kalsın diye (.legacy-theme).
// Bu iki sayfa yeni tasarım sistemine geçmez; eski Plus Jakarta Sans görünümünü korur.
const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-legacy",
  display: "swap",
});

export const metadata: Metadata = {
  title: "FORA",
  description: "Gayrimenkul geliştirici finans portalı",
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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="tr"
      suppressHydrationWarning
      className={cn(
        "font-sans",
        inter.variable,
        plexMono.variable,
        plusJakarta.variable
      )}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="antialiased">
        {children}
        <Toaster richColors position="top-center" />
      </body>
    </html>
  );
}
