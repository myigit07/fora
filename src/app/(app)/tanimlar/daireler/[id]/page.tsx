import { notFound } from "next/navigation";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { getPresignedDownloadUrl } from "@/lib/storage";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import { derivePricing, toPricingSource } from "@/lib/contract/pricing";
import { DaireKartiClient } from "./daire-karti-client";
import { ortakShares } from "@/lib/contract/ortak-report-distribution";

export const dynamic = "force-dynamic";

// Presigning throws if R2 is unconfigured or the SDK errors — the card must
// still render (fields, notes) without the file, so failures degrade to null.
async function safePresign(key: string | null): Promise<string | null> {
  if (!key) return null;
  try {
    return await getPresignedDownloadUrl(key);
  } catch {
    return null;
  }
}

export default async function DaireKartiPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUserPage();
  // GEÇİCİ (2026-09-11): SATIS erişim kısıtı kaldırıldı — FINANS/YONETICI ile eşit
  // erişim (kullanıcı kararı). KALICI hâlde SATIS /musteri-fisi'ye. bkz. CLAUDE.md.

  const { id } = await params;
  const [apartment, typeOptions, facadeOptions, activeSale] = await Promise.all([
    prisma.apartment.findUnique({
      where: { id },
      include: {
        project: true,
        notes: { orderBy: { createdAt: "desc" } },
      },
    }),
    prisma.apartmentTypeOption.findMany({
      where: { companyId: user.companyId, isActive: true },
      select: { name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.facadeOption.findMany({
      where: { companyId: user.companyId, isActive: true },
      select: { name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    // The apartment's ACTIVE (non-cancelled) sale, if any — the Satış Kartı is the
    // single source of truth, so this info is pulled live and read-only. An
    // apartment has at most one AKTIF sale (cancelling reverts it to MUSAIT).
    prisma.sale.findFirst({
      where: { apartmentId: id, status: "AKTIF", companyId: user.companyId },
      include: {
        // v2: the apartment's buyer(s) = its contract's uniform buyer list.
        contract: {
          select: {
            customers: {
              orderBy: { sortOrder: "asc" },
              select: { customer: { select: { name: true } } },
            },
            // Satılmış dairede Daire Kartı satışın (sözleşmenin) para birimini gösterir.
            currency: true,
            // ORTAK: tahsilat sözleşme düzeyinde → dairenin payı dağıtılarak bulunur
            // (önceden daire satırı boş olduğundan %0 görünüyordu).
            paymentEntryMode: true,
            sales: { select: { id: true, salePrice: true } },
            collections: { select: { contractAmount: true } },
          },
        },
        agent: { select: { name: true } },
        installments: { select: { amount: true } },
        // Borçtan düşen tutar (sözleşme para birimi).
        collections: { select: { contractAmount: true } },
      },
    }),
  ]);

  if (!apartment || apartment.project.companyId !== user.companyId) {
    notFound();
  }

  const planUrl = await safePresign(apartment.planKey);

  const saleInfo = activeSale
    ? (() => {
        const salePriceEur = Number(activeSale.salePrice);
        // Komisyon görünürlüğü + Baz Fiyat türetimi: tek kaynak (pricing.ts), aynı
        // ACENTE_ILE kapısı — gizli komisyon Baz üzerinden sızmaz.
        const pricingSource = toPricingSource({
          listPriceGrossEur: Number(activeSale.listPriceGross),
          listPriceNetEur: Number(activeSale.listPriceNet),
          salePriceEur,
          commissionAmountEur: Number(activeSale.commissionAmount),
          salesChannel: activeSale.salesChannel,
        });
        const contract = activeSale.contract;
        const collectedEur =
          contract?.paymentEntryMode === "ORTAK"
            ? ortakShares(
                contract.sales.map((x) => ({ id: x.id, price: Number(x.salePrice) })),
                contract.collections.reduce((sum, c) => sum + Number(c.contractAmount), 0)
              ).get(activeSale.id) ?? 0
            : activeSale.collections.reduce((sum, c) => sum + Number(c.contractAmount), 0);
        return {
          id: activeSale.id,
          contractId: activeSale.contractId,
          customerName: saleBuyerDisplayName(activeSale),
          agentName: activeSale.agent?.name ?? null,
          contractDate: activeSale.contractDate.toISOString(),
          currency: activeSale.contract?.currency ?? "EUR",
          salePriceEur,
          commissionAmountEur: pricingSource.commissionAmountEur,
          basePriceEur: derivePricing(pricingSource).basePriceEur,
          installmentCount: activeSale.installments.length,
          collectedEur,
          remainingEur: Math.max(0, salePriceEur - collectedEur),
        };
      })()
    : null;

  return (
    <DaireKartiClient
      canEdit={user.role !== "YONETICI"}
      typeOptions={typeOptions.map((t) => t.name)}
      facadeOptions={facadeOptions.map((f) => f.name)}
      project={{
        id: apartment.project.id,
        name: apartment.project.name,
        ada: apartment.project.ada,
        parsel: apartment.project.parsel,
        address: apartment.project.address,
      }}
      apartment={{
        id: apartment.id,
        unitNo: apartment.unitNo,
        floor: apartment.floor,
        type: apartment.type,
        orientation: apartment.orientation,
        areaM2: Number(apartment.areaM2),
        netAreaM2: apartment.netAreaM2 !== null ? Number(apartment.netAreaM2) : null,
        bathroomCount: apartment.bathroomCount,
        balconyCount: apartment.balconyCount,
        listPriceEur:
          apartment.listPrice !== null ? Number(apartment.listPrice) : null,
        listPriceCurrency: apartment.listPriceCurrency,
        status: apartment.status,
        hasPlan: !!apartment.planKey,
      }}
      planUrl={planUrl}
      saleInfo={saleInfo}
      notes={apartment.notes.map((n) => ({
        id: n.id,
        content: n.content,
        createdAt: n.createdAt.toISOString(),
        createdByName: n.createdByName,
      }))}
    />
  );
}
