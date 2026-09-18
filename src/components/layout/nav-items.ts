import type { LucideIcon } from "lucide-react";
import { LayoutDashboard, Building2, BarChart3, Settings2, Wallet, PlusCircle } from "lucide-react";

export type NavChild = {
  label: string;
  href: string;
};

export type NavItem = {
  label: string;
  href?: string;
  icon: LucideIcon;
  children?: NavChild[];
  action?: "quick-collection" | "quick-sale";
  roles?: string[];
  /** Render a divider line directly below this item in the sidebar. */
  separatorAfter?: boolean;
};

export const NAV_ITEMS: NavItem[] = [
  { label: "Genel Bakış", href: "/", icon: LayoutDashboard, separatorAfter: true },
  { label: "Satış Sözleşmeleri", href: "/satislar", icon: Building2, separatorAfter: true },
  {
    label: "Raporlar",
    icon: BarChart3,
    separatorAfter: true,
    // GEÇİCİ (2026-09-11): SATIS de Raporlar'ı görür — şu an FINANS/YONETICI ile eşit
    // erişimli (kullanıcı kararı). KALICI hâlde `roles: ["YONETICI", "FINANS"]` ile
    // SATIS'ten gizlenmeli. bkz. CLAUDE.md "Roles".
    children: [
      { label: "Satış Raporları", href: "/raporlar/satis" },
      { label: "Tahsilat & Alacak Raporları", href: "/raporlar/tahsilat-alacak" },
      { label: "Acente & Komisyon Raporları", href: "/raporlar/acente-komisyon" },
      { label: "Gerçekleşen Tahsilat Raporu", href: "/raporlar/gerceklesen-tahsilat" },
      { label: "Satış Ekibi Raporu", href: "/raporlar/satis-ekibi" },
    ],
  },
  // GEÇİCİ (2026-09-11): Hızlı işlemler SATIS'e de açık (FINANS ile eşit yetki,
  // kullanıcı kararı); YONETICI salt-okunur kaldığından görmez. KALICI hâlde
  // `roles: ["FINANS"]` olmalı. bkz. CLAUDE.md "Roles".
  {
    label: "Hızlı Yeni Satış Ekle",
    icon: PlusCircle,
    action: "quick-sale",
    roles: ["FINANS", "SATIS"],
  },
  {
    label: "Hızlı Tahsilat Girişi",
    icon: Wallet,
    action: "quick-collection",
    roles: ["FINANS", "SATIS"],
    separatorAfter: true,
  },
  {
    label: "Kartlar",
    icon: Settings2,
    children: [
      { label: "Projeler", href: "/tanimlar/projeler" },
      { label: "Daireler", href: "/tanimlar/daireler" },
      { label: "Acenteler", href: "/tanimlar/emlakcilar" },
      { label: "Müşteriler", href: "/tanimlar/musteriler" },
      // NOT (Part C): "Kullanıcılar" uygulama içinden kaldırıldı — kullanıcı
      // yönetimi yalnızca ADMIN_SECRET korumalı /admin panelinde yapılır.
      { label: "Firma Bilgileri", href: "/tanimlar/firma-ayarlari" },
    ],
  },
];
