import type { LucideIcon } from "lucide-react";
import { LayoutDashboard, Building2, BarChart3, Settings2, Wallet, PlusCircle } from "lucide-react";
import { can, type PermissionKey } from "@/lib/permissions";

// Menü görünürlüğü yetki haritasından (src/lib/permissions.ts): `permission` yoksa
// herkes görür. Menüden gizlemek yalnız arayüzdür; asıl engel sayfa/action guard'ıdır.
export type NavChild = {
  label: string;
  href: string;
  permission?: PermissionKey;
};

export type NavItem = {
  label: string;
  href?: string;
  icon: LucideIcon;
  children?: NavChild[];
  action?: "quick-collection" | "quick-sale";
  permission?: PermissionKey;
  /** Render a divider line directly below this item in the sidebar. */
  separatorAfter?: boolean;
};

export const NAV_ITEMS: NavItem[] = [
  { label: "Genel Bakış", href: "/", icon: LayoutDashboard, permission: "dashboard.view", separatorAfter: true },
  { label: "Satış Sözleşmeleri", href: "/satislar", icon: Building2, permission: "contract.view", separatorAfter: true },
  {
    label: "Raporlar",
    icon: BarChart3,
    permission: "reports.view",
    separatorAfter: true,
    children: [
      { label: "Satış Raporları", href: "/raporlar/satis" },
      { label: "Tahsilat & Alacak Raporları", href: "/raporlar/tahsilat-alacak" },
      { label: "Acente & Komisyon Raporları", href: "/raporlar/acente-komisyon" },
      { label: "Gerçekleşen Tahsilat Raporu", href: "/raporlar/gerceklesen-tahsilat" },
      { label: "Satış Ekibi Raporu", href: "/raporlar/satis-ekibi" },
    ],
  },
  {
    label: "Hızlı Yeni Satış Ekle",
    icon: PlusCircle,
    action: "quick-sale",
    permission: "sale.create",
  },
  {
    label: "Hızlı Tahsilat Girişi",
    icon: Wallet,
    action: "quick-collection",
    permission: "payment.quickCollection",
    separatorAfter: true,
  },
  {
    label: "Kartlar",
    icon: Settings2,
    children: [
      { label: "Projeler", href: "/tanimlar/projeler", permission: "definitions.view" },
      { label: "Daireler", href: "/tanimlar/daireler", permission: "definitions.view" },
      { label: "Acenteler", href: "/tanimlar/emlakcilar", permission: "definitions.view" },
      { label: "Müşteriler", href: "/tanimlar/musteriler", permission: "customer.view" },
      // Kullanıcı yönetimi uygulamada yok — yalnız ADMIN_SECRET korumalı /admin panelinde.
      { label: "Firma Bilgileri", href: "/tanimlar/firma-ayarlari", permission: "company.view" },
    ],
  },
];

/** Rolün görebileceği menü: izinsiz öğe ve alt öğeler çıkarılır, alt öğesi kalmayan grup gizlenir. */
export function navItemsFor(role: string | null | undefined): NavItem[] {
  return NAV_ITEMS.flatMap((item) => {
    if (item.permission && !can(role, item.permission)) return [];
    if (!item.children) return [item];
    const children = item.children.filter((c) => !c.permission || can(role, c.permission));
    return children.length > 0 ? [{ ...item, children }] : [];
  });
}
