import { redirect } from "next/navigation";
import { PlusCircle } from "lucide-react";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { ContractForm } from "../contract-form";
import { getPaymentCurrencyOptions } from "@/lib/payments";
import { EUR } from "@/lib/money";

export const dynamic = "force-dynamic";

export default async function YeniSatisPage() {
  const user = await requireUserPage();
  // GEÇİCİ (2026-09-11): SATIS de erişebilir (FINANS ile eşit yazma, kullanıcı kararı);
  // YONETICI salt-okunur engelli kalır. KALICI hâlde: if (user.role !== "FINANS").
  if (user.role !== "FINANS" && user.role !== "SATIS") {
    redirect("/");
  }

  const [
    projects,
    apartments,
    customers,
    agents,
    companyUsers,
    companyAuthorities,
    featureOptions,
    currencyOptions,
  ] = await Promise.all([
    prisma.project.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    // MUSAIT + REZERVE daireler seçilebilir (SATILDI hariç). Rezerve bir daire
    // seçilirse sihirbaz non-blocking uyarı gösterir (engellemez); bu yüzden
    // status'ü de taşıyoruz.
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
      select: {
        id: true,
        name: true,
        firmName: true,
      },
      orderBy: { name: "asc" },
    }),
    // İlk Satış Temsilcisi seçenekleri: firmadaki tüm AKTİF kullanıcılar (rol kısıtı yok).
    prisma.user.findMany({
      where: { companyId: user.companyId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    // Firma Yetkilisi havuzu: yalnızca Firma Kartında "Firma Yetkilileri" olarak
    // işaretlenmiş aktif kullanıcılar (CompanySalesContact) — tüm kullanıcılar değil.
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

  return (
    // data-contract-wizard-page: layout'taki <main> "overflow-y-auto" taşır ama
    // kaymaz (sayfa pencerede kayar); bu, main'i sticky'nin bağlandığı kaydırma
    // kabı yapıp sağdaki Sözleşme Özeti'nin yapışmasını engeller. Aşağıdaki kural
    // YALNIZ bu sayfa açıkken (işaret main içindeyken) main'in dikey overflow'unu
    // kaldırır; x ekseni "clip" (kaydırma kabı oluşturmaz, yatay taşmayı keser).
    // Küresel layout'a dokunmaz.
    <div className="relative space-y-4" data-contract-wizard-page>
      <style>{"main:has([data-contract-wizard-page]){overflow-y:visible;overflow-x:clip}"}</style>
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
        <PageHeader icon={PlusCircle} title="Yeni Satış" description="Yeni bir daire satışı (sözleşme) oluşturun." />
      </FadeIn>
      <div className="relative z-10">
        <ContractForm
          projects={projects}
          // listPrice (Prisma Decimal) yayılıma girmez: Client Component'e yalnız
          // düz değerler geçebilir — sayıya çevrilmiş hali listPriceEur'dur.
          apartments={apartments.map(({ listPrice, ...a }) => ({
            ...a,
            listPriceEur: listPrice == null ? null : Number(listPrice),
            listPriceCurrency: a.listPriceCurrency,
          }))}
          customers={customers}
          agents={agents}
          salesReps={companyUsers}
          companyAuthorities={companyAuthorities}
          apartmentFeatureOptions={featureOptions.map((o) => o.name)}
          currencyOptions={currencyOptions}
          showSummary
        />
      </div>
    </div>
  );
}
