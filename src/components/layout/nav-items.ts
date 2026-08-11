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
};

export const NAV_ITEMS: NavItem[] = [
  { label: "Kontrol Paneli", href: "/", icon: LayoutDashboard },
  { label: "Satışlar", href: "/satislar", icon: Building2 },
  { label: "Raporlar", href: "/raporlar", icon: BarChart3 },
  {
    label: "Hızlı Yeni Satış Ekle",
    icon: PlusCircle,
    action: "quick-sale",
    roles: ["FINANS"],
  },
  {
    label: "Hızlı Tahsilat Girişi",
    icon: Wallet,
    action: "quick-collection",
    roles: ["FINANS"],
  },
  {
    label: "Kartlar",
    icon: Settings2,
    children: [
      { label: "Projeler", href: "/tanimlar/projeler" },
      { label: "Daireler", href: "/tanimlar/daireler" },
      { label: "Acenteler", href: "/tanimlar/emlakcilar" },
      { label: "Müşteriler", href: "/tanimlar/musteriler" },
      { label: "Kullanıcılar", href: "/tanimlar/kullanicilar" },
      { label: "Firma Bilgileri", href: "/tanimlar/firma-ayarlari" },
    ],
  },
];
