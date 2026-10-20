// Raporlar / Genel Bakış / WhatsApp botu / Acente — TEK SaleForReports yükleyicisi
// (çoklu para birimi, Faz 2 commit 7). Önceden üç kopyaydı (get-report-sales.ts,
// (app)/page.tsx, whatsapp-ai.ts). EUR çevirisi YALNIZ burada yapılır; aggregations
// yalnız EUR alır ve ham (sözleşme birimi) tutarları asla toplamaz.
//
// Kurallar (CLAUDE.md "Çoklu para birimi kuralları"):
//   • Gerçekleşmemiş tutarlar (satış, liste, komisyon, kalan, vadesi geçmiş,
//     beklenen) SÖZLEŞME kuruyla (Contract.eurRate) EUR'ya çevrilir. Satış fiyatı
//     EUR'su contractEurShares ile — daire payları sözleşme EUR toplamını kuruşu
//     kuruşuna tutar (ağırlık: iptaller dahil sözleşmenin TÜM daireleri).
//   • Gerçekleşen tutarlar (tahsilat, komisyon ödemesi) kendi amountEur'larıyla
//     (ödeme günü kuru).
//   • FIFO / kalan / yüzde SÖZLEŞME para biriminde hesaplanır (collectedContract,
//     taksit `amount`) ve sonra EUR'ya çevrilir.
//   • Kur farkı = collectedEur − collectedAtContractRateEur. Her satışta kuruş
//     düzeyinde: salePriceEur = collectedEur − fxDiffEur + remainingEur.
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import { buildOrtakLedgers } from "@/lib/contract/ortak-report-ledgers";
import {
  CURRENT_SALES_REPS_SELECT,
  formatSalesRepNames,
  toSalesRepPeople,
  type SalesRepPerson,
} from "@/lib/contract/sales-reps";
import { EUR, contractEurShares, roundMoney, toEur } from "@/lib/money";

export type SaleForReports = {
  id: string;
  contractDate: Date;
  status: "AKTIF" | "IPTAL";
  // Sales channel — commission only applies (and is only counted) for ACENTE_ILE.
  salesChannel?: "FIRMA_DIREKT" | "FIRMA_TEMSILCISI_DIREKT" | "ACENTE_ILE" | null;

  // ── Para birimi ──
  /** Sözleşmenin tek para birimi (null-contract eski satış → EUR). */
  currency: string;
  /** Kilitli sözleşme kuru, orijinal→EUR (EUR → 1). */
  eurRate: number;

  // ── Fiyat — EUR (sözleşme kuruyla). Baz/İndirim pricing.ts ile bunlardan türetilir.
  listPriceGrossEur: number;
  listPriceNetEur: number;
  salePriceEur: number;
  commissionAmountEur: number;
  /** Satış fiyatı sözleşme biriminde (EUR dışı parantez gösterimi için). */
  salePrice: number;

  projectId: string;
  projectName: string;
  apartmentType: string;
  unitNo: string;
  customerName: string;
  contractId: string | null;
  contractNumber: string | null;
  paymentEntryMode: "DAIRE_BAZLI" | "ORTAK" | null;
  agentId: string | null;
  agentName: string | null;
  agentFirmName: string | null;
  // Güncel Satış Temsilcisi(leri) — contract-level, 0..N people (Madde 3).
  currentSalesReps: SalesRepPerson[];
  currentSalesRepNames: string | null;

  // ── Taksit + tahsilat (FIFO SÖZLEŞME biriminde) ──
  /** Taksitler, tutar SÖZLEŞME para biriminde. ORTAK: dairenin payı. */
  installments: { id: string; dueDate: Date; amount: number }[];
  /** Borçtan düşen toplam, SÖZLEŞME para biriminde (Σ contractAmount). */
  collectedContract: number;
  /** Gerçek EUR — tahsilat günü kuruyla (Σ amountEur). "Tahsil Edilen". */
  collectedEur: number;
  /** Aynı tahsilatın sözleşme kuruyla EUR'su (= toEur(collectedContract)). */
  collectedAtContractRateEur: number;
  /** Kur farkı = collectedEur − collectedAtContractRateEur (+ kazanç / − zarar). */
  fxDiffEur: number;
  /** Kalan (EUR, sözleşme kuruyla) = salePriceEur − collectedAtContractRateEur. */
  remainingEur: number;
  /** Kalan, SÖZLEŞME para biriminde (satır parantezleri) = salePrice − collectedContract. */
  remaining: number;

  // ── Komisyon (yalnız ACENTE_ILE'de anlamlı) ──
  /** Ödenen komisyon, gerçek EUR (ödeme günü kuru). */
  commissionPaidEur: number;
  /** Kalan komisyon (EUR, sözleşme kuruyla) = komisyon − ödenenin sözleşme kuruyla EUR'su. */
  commissionRemainingEur: number;
  /** Komisyon kur farkı = commissionPaidEur − ödenenin sözleşme kuruyla EUR'su. */
  commissionFxDiffEur: number;
  /** Komisyon / ödenen / kalan — SÖZLEŞME para biriminde (Acente satırları). */
  commissionAmount: number;
  commissionPaid: number;
  commissionRemaining: number;

  // Ham tahsilat kayıtları (gerçekleşen tahsilat listeleri). ORTAK'ta sözleşmenin
  // tahsilatı TEK satır olarak temsilci daireye bağlanır.
  collections: {
    id: string;
    date: Date;
    amountEur: number;
    contractAmount: number;
    paymentMethod: "BANKA" | "NAKIT";
    ortak?: { unitNosLabel: string; contractNumber: string | null };
  }[];
};

const SALE_SELECT = {
  id: true,
  contractId: true,
  contractDate: true,
  status: true,
  salesChannel: true,
  listPriceGross: true,
  listPriceNet: true,
  salePrice: true,
  commissionAmount: true,
  contract: {
    select: {
      contractNumber: true,
      paymentEntryMode: true,
      currency: true,
      eurRate: true,
      // contractEurShares ağırlığı: iptaller dahil sözleşmenin TÜM daireleri.
      sales: { select: { id: true, salePrice: true } },
      currentSalesReps: CURRENT_SALES_REPS_SELECT,
      customers: {
        orderBy: { sortOrder: "asc" },
        select: { customer: { select: { name: true } } },
      },
    },
  },
  project: { select: { id: true, name: true } },
  apartment: { select: { type: true, unitNo: true } },
  agent: { select: { id: true, name: true, firmName: true } },
  installments: { select: { id: true, dueDate: true, amount: true } },
  collections: {
    select: { id: true, collectionDate: true, amountEur: true, contractAmount: true, paymentMethod: true },
    orderBy: { collectionDate: "desc" },
  },
  commissionPayments: { select: { amountEur: true, contractAmount: true } },
} satisfies Prisma.SaleSelect;

/**
 * Firmanın satışlarını raporlar için EUR'ya çevrilmiş olarak yükler. Varsayılan
 * yalnız AKTIF satışlar; `where` ile daraltılır ya da (Genel Bakış) status açıkça
 * verilerek genişletilir. Yetki kontrolü ÇAĞIRANDADIR.
 */
export async function loadSalesForReports(
  companyId: string,
  where: Prisma.SaleWhereInput = { status: "AKTIF" }
): Promise<SaleForReports[]> {
  const sales = await prisma.sale.findMany({
    // Tenant scope can never be widened or overridden by the caller-supplied filter.
    where: { AND: [{ companyId }, where] },
    select: SALE_SELECT,
    orderBy: { contractDate: "asc" },
  });

  const ortakLedgers = await buildOrtakLedgers(companyId, sales);

  // Sözleşme başına satış fiyatı EUR payları (kuruş-tam), bir kez hesaplanır.
  const saleEurById = new Map<string, number>();
  for (const s of sales) {
    if (saleEurById.has(s.id)) continue;
    const rate = s.contract ? Number(s.contract.eurRate) : 1;
    if (!s.contract) {
      saleEurById.set(s.id, toEur(Number(s.salePrice), rate));
      continue;
    }
    for (const share of contractEurShares(
      s.contract.sales.map((x) => ({ id: x.id, price: Number(x.salePrice) })),
      rate
    )) {
      saleEurById.set(share.id, share.amountEur);
    }
  }

  return sales.map((s) => {
    const currency = s.contract?.currency ?? EUR;
    const eurRate = s.contract ? Number(s.contract.eurRate) : 1;
    const ledger =
      s.contract?.paymentEntryMode === "ORTAK" ? ortakLedgers.get(s.id) : undefined;

    const installments = ledger
      ? ledger.installments.map((i) => ({ id: i.id, dueDate: i.dueDate, amount: i.amountEur }))
      : s.installments.map((i) => ({ id: i.id, dueDate: i.dueDate, amount: Number(i.amount) }));
    const collections = ledger
      ? ledger.collections
      : s.collections.map((c) => ({
          id: c.id,
          date: c.collectionDate,
          amountEur: Number(c.amountEur),
          contractAmount: Number(c.contractAmount),
          paymentMethod: c.paymentMethod,
        }));

    const collectedContract = roundMoney(
      ledger
        ? ledger.totalCollected
        : s.collections.reduce((sum, c) => sum + Number(c.contractAmount), 0)
    );
    const collectedEur = roundMoney(
      ledger
        ? ledger.totalCollectedEur
        : s.collections.reduce((sum, c) => sum + Number(c.amountEur), 0)
    );
    const salePriceEur = saleEurById.get(s.id)!;
    const collectedAtContractRateEur = toEur(collectedContract, eurRate);

    const commissionAmountEur = toEur(Number(s.commissionAmount), eurRate);
    const commissionPaidEur = roundMoney(
      s.commissionPayments.reduce((sum, p) => sum + Number(p.amountEur), 0)
    );
    const commissionPaid = roundMoney(
      s.commissionPayments.reduce((sum, p) => sum + Number(p.contractAmount), 0)
    );
    const commissionPaidAtContractRateEur = toEur(commissionPaid, eurRate);
    const people = toSalesRepPeople(s.contract?.currentSalesReps);

    return {
      id: s.id,
      contractDate: s.contractDate,
      status: s.status,
      salesChannel: s.salesChannel,
      currency,
      eurRate,
      listPriceGrossEur: toEur(Number(s.listPriceGross), eurRate),
      listPriceNetEur: toEur(Number(s.listPriceNet), eurRate),
      salePriceEur,
      commissionAmountEur,
      salePrice: Number(s.salePrice),
      projectId: s.project.id,
      projectName: s.project.name,
      apartmentType: s.apartment.type,
      unitNo: s.apartment.unitNo,
      customerName: saleBuyerDisplayName(s),
      contractId: s.contractId,
      contractNumber: s.contract?.contractNumber ?? null,
      paymentEntryMode: s.contract?.paymentEntryMode ?? null,
      agentId: s.agent?.id ?? null,
      agentName: s.agent?.name ?? null,
      agentFirmName: s.agent?.firmName ?? null,
      currentSalesReps: people,
      currentSalesRepNames: formatSalesRepNames(people),
      installments,
      collectedContract,
      collectedEur,
      collectedAtContractRateEur,
      fxDiffEur: roundMoney(collectedEur - collectedAtContractRateEur),
      remainingEur: roundMoney(salePriceEur - collectedAtContractRateEur),
      remaining: roundMoney(Number(s.salePrice) - collectedContract),
      commissionPaidEur,
      commissionRemainingEur: roundMoney(commissionAmountEur - commissionPaidAtContractRateEur),
      commissionFxDiffEur: roundMoney(commissionPaidEur - commissionPaidAtContractRateEur),
      commissionAmount: Number(s.commissionAmount),
      commissionPaid,
      commissionRemaining: roundMoney(Number(s.commissionAmount) - commissionPaid),
      collections,
    };
  });
}
