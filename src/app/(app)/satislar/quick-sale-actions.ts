"use server";

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/guards";
import { can } from "@/lib/permissions";
import { getPaymentCurrencyOptions } from "@/lib/payments";
import { EUR } from "@/lib/money";

export type QuickSaleFormData = {
  projects: { id: string; name: string }[];
  apartments: {
    id: string;
    projectId: string;
    unitNo: string;
    type: string;
    floor: number;
    listPriceEur: number | null;
    listPriceCurrency: string;
    status: "MUSAIT" | "SATILDI" | "REZERVE";
  }[];
  customers: { id: string; name: string; phone: string | null }[];
  agents: { id: string; name: string; firmName: string | null }[];
  users: { id: string; name: string }[];
  // Firma Yetkilisi havuzu (CompanySalesContact) — tüm kullanıcılar değil.
  companyAuthorities: { id: string; name: string }[];
  apartmentFeatureOptions: string[];
  /** Sözleşme para birimi seçenekleri (firma kataloğu ∩ TCMB, EUR dahil). */
  currencyOptions: string[];
  /** definitions.write — sihirbazdaki "Yeni Acente Ekle". */
  canCreateAgent: boolean;
};

// Sidebar "Hızlı Yeni Satış Ekle" dialogu için form seçeneklerini yükler —
// /satislar/yeni sayfasındaki sorguların birebir aynısı.
export async function getQuickSaleFormData(): Promise<QuickSaleFormData> {
  const user = await requirePermission("sale.create");

  const [
    projects,
    apartments,
    customers,
    agents,
    users,
    companyAuthorities,
    featureOptions,
    currencyOptions,
  ] = await Promise.all([
    prisma.project.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    // MUSAIT + REZERVE seçilebilir (SATILDI hariç); REZERVE non-blocking uyarır.
    prisma.apartment.findMany({
      where: {
        project: { companyId: user.companyId },
        status: { in: ["MUSAIT", "REZERVE"] },
      },
      select: {
        id: true,
        projectId: true,
        unitNo: true,
        type: true,
        floor: true,
        listPrice: true,
        listPriceCurrency: true,
        status: true,
      },
      orderBy: [{ floor: "asc" }, { unitNo: "asc" }],
    }),
    prisma.customer.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true, phone: true },
      orderBy: { name: "asc" },
    }),
    prisma.agent.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true, firmName: true },
      orderBy: { name: "asc" },
    }),
    // İlk Satış Temsilcisi seçenekleri: firmadaki tüm AKTİF kullanıcılar.
    prisma.user.findMany({
      where: { companyId: user.companyId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    // Firma Yetkilisi havuzu: yalnızca "Firma Yetkilileri" olarak işaretlenmiş
    // aktif kullanıcılar (CompanySalesContact).
    prisma.user.findMany({
      where: {
        companyId: user.companyId,
        isActive: true,
        salesContactFor: { some: {} },
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    // Active "Daire Özellikleri" catalog for this company (required multi-select).
    prisma.apartmentFeatureOption.findMany({
      where: { companyId: user.companyId, isActive: true },
      select: { name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    // Sözleşme para birimi seçenekleri (katalog ∩ TCMB; EUR her zaman dahil).
    getPaymentCurrencyOptions(user.companyId, [EUR]),
  ]);

  return {
    projects,
    // listPrice (Prisma Decimal) yayılıma girmez: server action dönüşü düz değer
    // olmalı — sayıya çevrilmiş hali listPriceEur'dur.
    apartments: apartments.map(({ listPrice, ...a }) => ({
      ...a,
      listPriceEur: listPrice == null ? null : Number(listPrice),
      listPriceCurrency: a.listPriceCurrency,
    })),
    customers,
    agents,
    users,
    companyAuthorities,
    apartmentFeatureOptions: featureOptions.map((o) => o.name),
    currencyOptions,
    canCreateAgent: can(user.role, "definitions.write"),
  };
}
