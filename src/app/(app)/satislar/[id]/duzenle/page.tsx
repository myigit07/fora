import { notFound, redirect } from "next/navigation";
import { Pencil } from "lucide-react";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { SaleForm } from "../../sale-form";
import {
  parseApartmentFeatures,
  NO_FEATURES_VALUE,
} from "../../apartment-features";

export const dynamic = "force-dynamic";

export default async function SatisDuzenlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUserPage();
  const { id } = await params;

  const sale = await prisma.sale.findUnique({
    where: { id },
    include: {
      installments: { orderBy: { installmentNo: "asc" } },
      // v2: the edit form's "Müşteri" initial value = the contract's first buyer.
      contract: { select: { customers: { orderBy: { sortOrder: "asc" }, select: { customerId: true } } } },
    },
  });

  if (!sale || sale.companyId !== user.companyId) {
    notFound();
  }
  // The Satış Kartı detail route was removed (Faz 5b); bounce back to the parent
  // Sözleşme Kartı (or the list for a legacy null-contract sale).
  const backHref = sale.contractId ? `/sozlesmeler/${sale.contractId}` : "/satislar";
  // GEÇİCİ (2026-09-11): SATIS de düzenleyebilir (FINANS ile eşit yazma, kullanıcı
  // kararı); YONETICI salt-okunur engelli kalır. KALICI hâlde: if (user.role !== "FINANS").
  if (user.role !== "FINANS" && user.role !== "SATIS") {
    redirect(backHref);
  }
  if (sale.status !== "AKTIF") {
    redirect(backHref);
  }

  const [
    projects,
    apartments,
    customers,
    agents,
    salesReps,
    salesManagers,
    companyAuthorities,
    featureOptions,
  ] = await Promise.all([
    prisma.project.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.apartment.findMany({
      where: {
        project: { companyId: user.companyId },
        // MUSAIT + REZERVE seçilebilir; ayrıca mevcut satışın dairesi (SATILDI olsa
        // bile) listede kalmalı ki düzenleme onu gösterebilsin.
        OR: [{ status: { in: ["MUSAIT", "REZERVE"] } }, { id: sale.apartmentId }],
      },
      select: {
        id: true,
        projectId: true,
        unitNo: true,
        type: true,
        floor: true,
        listPriceEur: true,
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
    // Aktif tüm kullanıcılar (rol kısıtı yok) + pasifleşmiş olsa bile satışın
    // mevcut temsilcisi, ki düzenlemede seçili değer kaybolmasın.
    prisma.user.findMany({
      where: {
        companyId: user.companyId,
        OR: [{ isActive: true }, ...(sale.salesRepId ? [{ id: sale.salesRepId }] : [])],
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    // Aktif tüm kullanıcılar (rol kısıtı yok) + pasifleşmiş olsa bile satışın
    // mevcut sorumlusu, ki düzenlemede seçili değer kaybolmasın.
    prisma.user.findMany({
      where: {
        companyId: user.companyId,
        OR: [{ isActive: true }, ...(sale.salesManagerId ? [{ id: sale.salesManagerId }] : [])],
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    // Firma Yetkilisi havuzu: aktif "Firma Yetkilileri" (CompanySalesContact) +
    // pasifleşmiş/havuzdan çıkmış olsa bile satışın mevcut yetkilisi (seçili
    // değer düzenlemede kaybolmasın).
    prisma.user.findMany({
      where: {
        companyId: user.companyId,
        OR: [
          { isActive: true, salesContactFor: { some: {} } },
          ...(sale.companyAuthorityId ? [{ id: sale.companyAuthorityId }] : []),
        ],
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
  ]);

  // Pre-select stored features; an existing sale with no stored features maps to
  // the "Yok" sentinel so the now-required field is valid without forcing a
  // re-pick (historical sales stay editable).
  const storedFeatures = parseApartmentFeatures(sale.apartmentFeatures);
  const initialFeatures =
    storedFeatures.length > 0 ? storedFeatures : [NO_FEATURES_VALUE];

  return (
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
        <PageHeader icon={Pencil} title="Satışı Düzenle" description="Satış bilgilerini güncelleyin." />
      </FadeIn>
      <SaleForm
        saleId={sale.id}
        contractId={sale.contractId}
        initialValues={{
          projectId: sale.projectId,
          apartmentId: sale.apartmentId,
          customerId: sale.contract?.customers[0]?.customerId ?? "",
          agentId: sale.agentId ?? "",
          agencyRepName: sale.agencyRepName ?? "",
          salesChannel: sale.salesChannel ?? undefined,
          salesRepId: sale.salesRepId ?? "",
          salesManagerId: sale.salesManagerId ?? "",
          companyAuthorityId: sale.companyAuthorityId ?? "",
          contractDate: sale.contractDate,
          // Stored override flags drive the form's yellow warnings and whether Net
          // keeps following Brüt (a manual Net stays put).
          listPriceGrossEur: Number(sale.listPriceGrossEur),
          listPriceGrossManual: sale.listPriceGrossManual,
          listPriceNetEur: Number(sale.listPriceNetEur),
          listPriceNetManual: sale.listPriceNetManual,
          salePriceEur: Number(sale.salePriceEur),
          commissionAmountEur: Number(sale.commissionAmountEur),
          extraWorksAmountEur: Number(sale.extraWorksAmountEur),
          deliveryDelayPenaltyEur:
            sale.deliveryDelayPenaltyEur !== null
              ? Number(sale.deliveryDelayPenaltyEur)
              : 0,
          masrafKimOder: sale.masrafKimOder ?? undefined,
          installments: sale.installments.map((inst) => ({
            dueDate: inst.dueDate,
            amountEur: Number(inst.amountEur),
          })),
          apartmentFeatures: initialFeatures,
          notes: sale.notes ?? "",
        }}
        projects={projects}
        apartments={apartments.map((a) => ({
          ...a,
          listPriceEur: a.listPriceEur == null ? null : Number(a.listPriceEur),
        }))}
        customers={customers}
        agents={agents}
        salesReps={salesReps}
        salesManagers={salesManagers}
        companyAuthorities={companyAuthorities}
        apartmentFeatureOptions={featureOptions.map((o) => o.name)}
      />
    </div>
  );
}
