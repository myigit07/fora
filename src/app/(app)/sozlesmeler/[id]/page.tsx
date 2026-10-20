import { notFound } from "next/navigation";
import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { CONTRACT_LANGUAGE_LABELS, languageAvailability } from "@/lib/contract/language";
import { Ban, Building2, Download, FileCheck, FileText, Layers, Users } from "lucide-react";
import { requirePermissionPage } from "@/lib/guards";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { sensitiveFileLink } from "@/lib/file-links";
import { collectMissingContractFields } from "@/lib/contract/fill";
import { Money, MoneyWithEur } from "@/components/ui/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FadeIn } from "@/components/ui/fade-in";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CONTRACT_PAYMENT_MODE_LABELS } from "@/lib/labels";
import { computeInstallmentAllocations, isOverdueStatus } from "@/lib/installment-status";
import { SaleCard } from "../../satislar/[id]/sale-card";
import { GenerateContractButton } from "../../satislar/[id]/generate-contract-button";
import { ContractEditDialog } from "../../satislar/contract-edit-dialog";
import { ContractRateDialog } from "./contract-rate-dialog";
import { ContractCurrencyDialog } from "./contract-currency-dialog";
import {
  CONTRACT_CURRENCY_SELECTION_ENABLED,
  contractEurShares,
  formatContractRateInfo,
  formatRate,
  toEur,
} from "@/lib/money";
import { BundledContractButton } from "../../tanimlar/musteriler/[id]/bundled-contract-button";
import { ContractCollectionButton } from "./contract-collection-button";
import { ApartmentAccordion } from "./apartment-accordion";
import { CancelContractButton } from "./cancel-contract-button";
import { PriceSummaryD2 } from "./price-summary-d2";
import { SignedContractUploadButton } from "./signed-contract-upload";
import { ContractNotes } from "./contract-notes";
import { ContractSalesReps } from "./contract-sales-reps";
import {
  CURRENT_SALES_REPS_SELECT,
  INITIAL_SALES_REPS_SELECT,
  toSalesRepPeople,
} from "@/lib/contract/sales-reps";
import { aggregatePricing, toPricingSource } from "@/lib/contract/pricing";
import { InstallmentPlanTable, type InstallmentPlanRow } from "./payment-tables/installment-plan-table";
import { CollectionsTable, type CollectionTotals } from "./payment-tables/collections-table";
import {
  CommissionPaymentsTable,
  type CommissionPaymentRow,
} from "./payment-tables/commission-payments-table";
import type { SerializedCollection } from "../../satislar/[id]/actions";

export const dynamic = "force-dynamic";

// Tahsilat satırı alanları — daire (Sale) ve ORTAK (Contract) tahsilatları için aynı
// seçim; ortak Tahsilatlar tablosu (payment-tables/collections-table) bunu gösterir.
const COLLECTION_ROW_SELECT = {
  id: true,
  saleId: true,
  collectionDate: true,
  amountEur: true,
  contractAmount: true,
  originalAmount: true,
  originalCurrency: true,
  exchangeRateType: true,
  exchangeRate: true,
  contractRate: true,
  paymentMethod: true,
  notes: true,
} satisfies Prisma.CollectionSelect;

function toCollectionRow(c: Prisma.CollectionGetPayload<{ select: typeof COLLECTION_ROW_SELECT }>): SerializedCollection {
  return {
    id: c.id,
    saleId: c.saleId,
    collectionDate: c.collectionDate,
    amountEur: Number(c.amountEur),
    contractAmount: Number(c.contractAmount),
    originalAmount: Number(c.originalAmount),
    originalCurrency: c.originalCurrency,
    exchangeRateType: c.exchangeRateType,
    exchangeRate: c.exchangeRate === null ? null : Number(c.exchangeRate),
    contractRate: c.contractRate === null ? null : Number(c.contractRate),
    paymentMethod: c.paymentMethod,
    notes: c.notes,
  };
}

// FIFO taksit satırları + vadesi geçmiş kalan (computeInstallmentAllocations tek kaynak).
function installmentRows(
  installments: { id: string; installmentNo: number; dueDate: Date; amount: Prisma.Decimal }[],
  collected: number
) {
  const allocation = computeInstallmentAllocations(
    installments.map((i) => ({
      id: i.id,
      dueDate: i.dueDate,
      amountEur: Number(i.amount),
      installmentNo: i.installmentNo,
    })),
    collected
  );
  const rows: InstallmentPlanRow[] = installments.map((i) => {
    const a = allocation.byId[i.id];
    return {
      id: i.id,
      installmentNo: i.installmentNo,
      dueDate: i.dueDate,
      amount: Number(i.amount),
      remaining: a?.remaining ?? Number(i.amount),
      status: a?.status ?? "BEKLIYOR",
    };
  });
  const overdue = rows.reduce((sum, r) => (isOverdueStatus(r.status) ? sum + r.remaining : sum), 0);
  return { rows, overdue, overpayment: allocation.totalOverpayment };
}

// Full ContractSaleInput shape (for the missing-field warnings + generation).
const CONTRACT_SALE_INCLUDE = {
  company: {
    select: {
      name: true,
      address: true,
      contactPhones: true,
      contactEmails: true,
      bankAccounts: {
        select: {
          currency: true,
          bankNameBranch: true,
          bankName: true,
          branchName: true,
          accountName: true,
          bankAddress: true,
          iban: true,
          swift: true,
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      },
    },
  },
  project: true,
  apartment: true,
  agent: true,
  companyAuthority: { select: { name: true } },
  installments: { orderBy: { installmentNo: "asc" } },
  // Daire tahsilatları (Daire Bazlı) — sayfadaki Tahsilatlar tablosu + kalan/FIFO.
  // contractAmount = borçtan düşen tutar (sözleşme para birimi). ORTAK'ta boş.
  collections: { orderBy: { collectionDate: "desc" }, select: COLLECTION_ROW_SELECT },
  // Komisyon ödemeleri — sayfadaki Komisyon tablosu (yalnız ACENTE_İLE daire).
  commissionPayments: { orderBy: { paymentDate: "desc" } },
  expenseItems: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
  // v2: the missing-field check + generation read the singular alici_* detail tags
  // from the contract's FIRST buyer, so each nested sale needs its buyer list.
  contract: {
    select: {
      customers: {
        orderBy: { sortOrder: "asc" },
        select: {
          customerId: true,
          sortOrder: true,
          ownershipPercent: true,
          customer: {
            select: {
              name: true,
              nationality: true,
              passportNo: true,
              motherName: true,
              fatherName: true,
              address: true,
              phone: true,
              email: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.SaleInclude;

// Contract-level buyer rows (v2): one uniform buyer list for the whole contract,
// with each buyer's ownership % (explicit, else even split).
function buyerRows(
  links: { customerId: string; ownershipPercent: Prisma.Decimal | null; customer: { name: string } }[]
) {
  const anyPct = links.some((l) => l.ownershipPercent != null);
  const even = links.length > 0 ? Math.round((100 / links.length) * 100) / 100 : 100;
  return links.map((l) => ({
    customerId: l.customerId,
    name: l.customer.name,
    percent: anyPct ? Number(l.ownershipPercent) : even,
  }));
}

export default async function SozlesmeKartiPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePermissionPage("contract.view");
  const { id } = await params;

  const contract = await prisma.contract.findFirst({
    where: { id, companyId: user.companyId },
    include: {
      // Faz 5c: cancelledAt/By drive the read-only (archived) state.
      cancelledBy: { select: { name: true } },
      // Satış temsilcileri (Madde 3): İlk (değişmez) + Güncel + Güncel'in tarihçesi.
      initialSalesReps: INITIAL_SALES_REPS_SELECT,
      currentSalesReps: CURRENT_SALES_REPS_SELECT,
      // Sözleşme Notu (append-only) — en yenisi önce; güncel not = ilk satır.
      notes: {
        orderBy: { createdAt: "desc" },
        select: { id: true, content: true, createdAt: true, createdByName: true },
      },
      salesRepHistory: {
        orderBy: { changedAt: "desc" },
        select: { id: true, userName: true, action: true, changedByName: true, changedAt: true },
      },
      customers: {
        orderBy: { sortOrder: "asc" },
        select: {
          customerId: true,
          ownershipPercent: true,
          customer: { select: { id: true, name: true } },
        },
      },
      // ORTAK-mode shared installment plan (attached to the Contract). Empty for
      // DAIRE_BAZLI contracts.
      installments: { orderBy: { installmentNo: "asc" } },
      // ORTAK-mode shared collections (attached to the Contract, not a Sale).
      // Empty for DAIRE_BAZLI (those live per-sale). Drives the ORTAK
      // contract-level tahsilat/kalan figures + the price-ratio info card, and is
      // listed in the "Ortak Tahsilatlar" table below.
      collections: { orderBy: { collectionDate: "desc" }, select: COLLECTION_ROW_SELECT },
      sales: { orderBy: { createdAt: "asc" }, include: CONTRACT_SALE_INCLUDE },
    },
  });
  if (!contract) notFound();

  // Yazma düğmeleri yetki haritasından (src/lib/permissions.ts), işlem başına bir
  // anahtar. Faz 5c: iptal edilmiş sözleşme salt-okunurdur (arşiv) — hepsi kapanır.
  const isCancelled = contract.cancelledAt != null;
  const open = !isCancelled;
  const canWord = can(user.role, "contract.word.generate") && open;
  const canPay = can(user.role, "payment.write") && open;
  const canManage = can(user.role, "contract.manage") && open;
  const canBuyers = can(user.role, "contract.buyersFeatures.edit") && open;
  const canSalesRep = can(user.role, "contract.salesRep.edit") && open;
  const cancelledByName = contract.cancelledBy?.name ?? null;
  const sales = contract.sales;
  const isSingle = sales.length === 1;
  const buyers = contract.customers.map((c) => c.customer);
  // v2: one uniform buyer list for the whole contract (applies to every daire).
  const contractBuyerRows = buyerRows(
    contract.customers.map((c) => ({
      customerId: c.customerId,
      ownershipPercent: c.ownershipPercent,
      customer: { name: c.customer.name },
    }))
  );

  // Per-sale figures: apartment attributes (canonical Daire Kartı set) + the full
  // per-Sale price breakdown, rendered inside each daire's own block below.
  // Buyers/ownership are contract-level (shown once in Alıcılar), NOT per apartment.
  const saleViews = sales.map((s) => {
    const isAgent = s.salesChannel === "ACENTE_ILE";
    const salePrice = Number(s.salePrice);
    // Fiyat KAYNAK alanları — Baz / Brüt-Net İndirim D2'de pricing.ts ile türetilir.
    const pricingSource = toPricingSource({
      listPriceGrossEur: Number(s.listPriceGross),
      listPriceNetEur: Number(s.listPriceNet),
      salePriceEur: salePrice,
      commissionAmountEur: Number(s.commissionAmount),
      salesChannel: s.salesChannel,
    });
    const extraWorks = Number(s.extraWorksAmount);
    const penalty =
      s.deliveryDelayPenalty != null ? Number(s.deliveryDelayPenalty) : 0;
    const collected = s.collections.reduce((sum, c) => sum + Number(c.contractAmount), 0);
    return {
      id: s.id,
      projectName: s.project.name,
      unitNo: s.apartment.unitNo,
      floor: s.apartment.floor,
      type: s.apartment.type,
      orientation: s.apartment.orientation,
      areaM2: Number(s.apartment.areaM2),
      netAreaM2: s.apartment.netAreaM2 != null ? Number(s.apartment.netAreaM2) : null,
      bathroomCount: s.apartment.bathroomCount,
      balconyCount: s.apartment.balconyCount,
      status: s.status,
      isAgent,
      pricingSource,
      salePrice,
      extraWorks,
      penalty,
      collected,
      remaining: salePrice - collected,
      collectedPercent: salePrice > 0 ? Math.round((collected / salePrice) * 100) : 0,
    };
  });
  // Genel Toplam — Σ across every apartment. Price figures come from ONE source
  // (aggregatePricing: sums the stored source fields, derives Baz/İndirim and the
  // ratios from those totals — never an average of per-daire ratios).
  const pricingTotals = aggregatePricing(saleViews.map((v) => v.pricingSource));
  // Çoklu para birimi: tüm tutarlar sözleşme biriminde; satır tablolarında EUR dışı
  // sözleşmede soluk EUR parantezi (sözleşme kuruyla, daire payları kuruş-tam).
  const currency = contract.currency;
  const eurRate = Number(contract.eurRate);
  const rateInfo = formatContractRateInfo(eurRate, currency, contract.rateSource, contract.rateDate);
  const saleEurById = new Map(
    contractEurShares(
      sales.map((s) => ({ id: s.id, price: Number(s.salePrice) })),
      eurRate
    ).map((x) => [x.id, x.amountEur])
  );
  const totals = saleViews.reduce(
    (acc, v) => ({
      extraWorks: acc.extraWorks + v.extraWorks,
      penalty: acc.penalty + v.penalty,
      collected: acc.collected + v.collected,
    }),
    { extraWorks: 0, penalty: 0, collected: 0 }
  );
  const totalSale = pricingTotals.salePriceEur;
  // Contract-level collected is mode-aware: DAIRE_BAZLI sums each daire's own
  // collections; ORTAK reads the single shared list on the Contract (per-daire
  // collections are empty there). This keeps Toplam Tahsilat/Kalan correct for
  // every mode (Part E).
  const isOrtak = contract.paymentEntryMode === "ORTAK";
  const sharedCollected = contract.collections.reduce(
    (sum, c) => sum + Number(c.contractAmount),
    0
  );
  const contractCollected = isOrtak ? sharedCollected : totals.collected;
  // Fazla ödeme durumunda negatif "kalan" göstermeyiz; fazlalık ayrı bir satırda
  // (Fazla Ödeme) yüzeye çıkar (bkz. contractOverpayment).
  const contractRemaining = Math.max(0, totalSale - contractCollected);
  // Fiyat özeti tahsilat halkası yüzdesi (D2 tasarımı). Halkanın SVG dash
  // geometrisi PriceSummaryD2 bileşeninin içinde hesaplanır.
  const collectedPercent =
    totalSale > 0 ? Math.min(100, Math.round((contractCollected / totalSale) * 100)) : 0;

  // Ödeme tabloları (Taksit Planı / Tahsilatlar / Komisyon) — FIFO dağıtım
  // compute-on-read. ORTAK'ta tek paylaşımlı plan + paylaşımlı tahsilat (sözleşme
  // seviyesi); Daire Bazlı'da her dairenin kendi planı ve tahsilatı. Yazma
  // düğmeleri: düzenleme yetkisi + iptal edilmemiş sözleşme + AKTİF daire.
  const shared = installmentRows(contract.installments, sharedCollected);
  const sharedTotals: CollectionTotals = {
    collected: sharedCollected,
    remaining: totalSale - sharedCollected,
    overdue: shared.overdue,
    overpayment: shared.overpayment,
  };
  const salePayments = sales.map((s) => {
    const collectionRows = s.collections.map(toCollectionRow);
    const collected = collectionRows.reduce((sum, c) => sum + c.contractAmount, 0);
    const plan = installmentRows(s.installments, collected);
    const commissionAmount = Number(s.commissionAmount);
    const commissionRows: CommissionPaymentRow[] = s.commissionPayments.map((p) => ({
      id: p.id,
      paymentDate: p.paymentDate,
      originalAmount: Number(p.originalAmount),
      originalCurrency: p.originalCurrency,
      exchangeRateType: p.exchangeRateType,
      exchangeRate: p.exchangeRate == null ? null : Number(p.exchangeRate),
      contractAmount: Number(p.contractAmount),
      amountEur: Number(p.amountEur),
      paymentMethod: p.paymentMethod,
      notes: p.notes,
    }));
    const commissionPaid = commissionRows.reduce((sum, p) => sum + p.contractAmount, 0);
    return {
      saleId: s.id,
      heading: `${s.project.name} · Daire ${s.apartment.unitNo}`,
      cancelled: s.status !== "AKTIF",
      isAgent: s.salesChannel === "ACENTE_ILE",
      canEdit: canPay && s.status === "AKTIF",
      installments: plan.rows,
      collections: collectionRows,
      collectionTotals: {
        collected,
        remaining: Number(s.salePrice) - collected,
        overdue: plan.overdue,
        overpayment: plan.overpayment,
      } satisfies CollectionTotals,
      commissions: commissionRows,
      commissionTotals: {
        amount: commissionAmount,
        paid: commissionPaid,
        remaining: commissionAmount - commissionPaid,
      },
    };
  });
  const contractOverpayment = isOrtak
    ? shared.overpayment
    : salePayments.reduce((sum, p) => sum + p.collectionTotals.overpayment, 0);

  // Apartments offered by the contract-level "Tahsilat Ekle" picker (AKTIF only —
  // a cancelled sale takes no new collection).
  const collectableApartments = sales
    .filter((s) => s.status === "AKTIF")
    .map((s) => ({
      saleId: s.id,
      label: `${s.project.name} — Daire ${s.apartment.unitNo}`,
    }));

  // Generated / signed contract files open only through the audited /api/dosyalar
  // route (never presigned at render).
  const canDownloadContract = can(user.role, "contract.download");

  // Sözleşme Geçmişi — generated documents tagged with this contract.
  const generated = await prisma.generatedContract.findMany({
    where: { contractId: id },
    orderBy: { generatedAt: "desc" },
    select: {
      id: true,
      saleId: true,
      fileName: true,
      generatedAt: true,
      generatedByName: true,
      language: true,
    },
  });
  const history = await Promise.all(
    generated.map(async (g) => ({
      id: g.id,
      fileName: g.fileName,
      generatedAt: g.generatedAt,
      generatedByName: g.generatedByName,
      bundled: g.saleId === null,
      // Sözleşme dili rozeti; dil seçicisinden önceki kayıtlarda null (rozet yok).
      language: g.language,
      downloadUrl: canDownloadContract ? sensitiveFileLink("uretilen-sozlesme", g.id) : null,
    }))
  );

  // İmzalı Sözleşme — append-only uploads of the wet-signed scan (PDF), newest first.
  const signedUploadRows = await prisma.signedContractUpload.findMany({
    where: { contractId: id },
    orderBy: { uploadedAt: "desc" },
    select: {
      id: true,
      originalFileName: true,
      uploadedAt: true,
      uploadedByName: true,
      uploadedBy: { select: { name: true } },
    },
  });
  const signedUploads = await Promise.all(
    signedUploadRows.map(async (u) => ({
      id: u.id,
      fileName: u.originalFileName,
      uploadedAt: u.uploadedAt,
      uploadedByName: u.uploadedBy?.name ?? u.uploadedByName,
      downloadUrl: canDownloadContract ? sensitiveFileLink("imzali-sozlesme", u.id) : null,
    }))
  );
  // İmzalı sözleşme yükleme: contract.signed.upload (FINANS, SATIS); iptalli sözleşme salt-okunur.
  const canUploadSigned = can(user.role, "contract.signed.upload") && open;

  // Güncel Satış Temsilcisi "Ekle" listesi — yalnız aktif kullanıcılar (rol kısıtı yok);
  // yalnız temsilci düzenleyebilen role ve iptal edilmemiş sözleşmede çekilir.
  const activeUsers = canSalesRep
    ? await prisma.user.findMany({
        where: { companyId: user.companyId, isActive: true },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      })
    : [];

  // Generation button data. Single-apartment → TEKLI (generateContract); multi → TOPLU (bundled).
  // Per-language availability of that type's ACTIVE template → language picker.
  const templateType = isSingle ? "TEKLI" : "TOPLU";
  const activeTemplates = await prisma.contractTemplate.findMany({
    where: { companyId: user.companyId, type: templateType, isActive: true },
    select: { language: true },
  });
  const templateLanguages = languageAvailability(activeTemplates.map((t) => t.language));

  const singleSale = isSingle ? sales[0] : null;
  const bundledSales = sales.map((s) => {
    const hasAgent = s.salesChannel === "ACENTE_ILE" && s.agent != null;
    return {
      id: s.id,
      label: `${s.project.name} — Daire ${s.apartment.unitNo}`,
      isActive: s.status === "AKTIF",
      missingFields: collectMissingContractFields(s),
      agentId: hasAgent ? s.agent!.id : null,
      agentName: hasAgent ? s.agent!.firmName?.trim() || s.agent!.name : null,
    };
  });
  const primaryBuyerId = buyers[0]?.id ?? "";

  return (
    <div className="relative space-y-4">
      <div className="relative z-10 text-sm text-muted-foreground">
        <Link href="/satislar" className="hover:underline">
          Satış Sözleşmeleri
        </Link>
        {" / "}
        <span className="text-foreground">Sözleşme {contract.contractNumber}</span>
      </div>

      {/* Header strip */}
      <FadeIn className="relative z-10 rounded-lg border border-primary/20 bg-primary/5 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="icon-chip">
              <FileText className="h-4.5 w-4.5 text-muted-foreground" />
            </div>
            <div>
              <h1 className="font-heading text-xl font-semibold tracking-[-0.017em] text-foreground sm:text-2xl">
                Sözleşme {contract.contractNumber}
              </h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {contract.contractDate.toLocaleDateString("tr-TR")} · {sales.length} daire ·{" "}
                {buyers.length} alıcı
              </p>
            </div>
          </div>
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <Money value={totalSale} currency={currency} className="text-2xl font-semibold tracking-tight" />
            {/* Contract-level tahsilat/kalan — always visible regardless of
                mode/count or the accordion state (Part E). */}
            <p className="text-xs text-muted-foreground">
              Tahsilat: <Money value={contractCollected} currency={currency} /> · Kalan:{" "}
              <Money value={contractRemaining} currency={currency} />
            </p>
            {/* Kilitli sözleşme kuru — yalnız EUR dışı sözleşmede. */}
            {rateInfo && (
              <p className="font-money text-xs text-muted-foreground tabular-nums">{rateInfo}</p>
            )}
            {contractOverpayment > 0 && (
              <p className="text-xs font-medium text-warning-text">
                Fazla Ödeme: <Money value={contractOverpayment} currency={currency} />
              </p>
            )}
            <div className="flex items-center gap-2">
              {isCancelled && <Badge variant="danger">İptal Edilmiş</Badge>}
              <Badge variant="outline">
                {CONTRACT_PAYMENT_MODE_LABELS[contract.paymentEntryMode] ?? contract.paymentEntryMode}
              </Badge>
            </div>
          </div>
        </div>

        {/* Faz 5c — İptal edilmiş sözleşme banner'ı: salt-okunur/arşiv olduğunu net
            gösterir. Tüm veri görünür kalır; yalnızca yazma aksiyonları gizlenir. */}
        {isCancelled && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-danger-border bg-danger-bg p-3 text-sm text-danger-text">
            <Ban className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Bu sözleşme iptal edilmiştir.</p>
              <p className="mt-0.5 text-xs">
                {contract.cancelledAt!.toLocaleDateString("tr-TR")}
                {cancelledByName ? ` · ${cancelledByName}` : ""} tarafından iptal edildi.
                İçindeki tüm satışlar iptal edilmiş, daireler serbest bırakılmıştır. Sözleşme
                yalnızca kayıt/arşiv amaçlı görüntülenebilir; üzerinde değişiklik yapılamaz.
              </p>
            </div>
          </div>
        )}

        {/* Action row */}
        <div className="mt-4 flex flex-col gap-2 [&_a]:w-full [&_button]:w-full sm:flex-row sm:flex-wrap sm:items-center sm:[&_a]:w-auto sm:[&_button]:w-auto">
          {canWord &&
            (isSingle && singleSale ? (
              <GenerateContractButton
                saleId={singleSale.id}
                languages={templateLanguages}
                missingFields={collectMissingContractFields(singleSale)}
                priorCount={history.length}
                latestGeneratedAt={generated[0] ? generated[0].generatedAt.toISOString() : null}
                canOpenCompany={can(user.role, "company.view")}
              />
            ) : (
              <BundledContractButton
                customerId={primaryBuyerId}
                sales={bundledSales}
                languages={templateLanguages}
                contractId={contract.id}
                triggerLabel="Sözleşme Oluştur"
                canOpenCompany={can(user.role, "company.view")}
              />
            ))}
          {/* Müşteri Fişi — read-only, always available (even for cancelled). */}
          <a href={`/api/sozlesmeler/${contract.id}/musteri-fisi`}>
            <Button variant="outline">
              <Download className="h-4 w-4" />
              Müşteri Fişi İndir
            </Button>
          </a>
          {canPay && (isOrtak || collectableApartments.length > 0) && (
            <ContractCollectionButton
              contractId={contract.id}
              isOrtak={isOrtak}
              apartments={collectableApartments}
            />
          )}
          {/* Alıcılar bölümü contract.buyersFeatures.edit; Daireler bölümü sunucuda
              contract.manage ile eklenir (bkz. getContractEditData). */}
          {canBuyers && <ContractEditDialog contractId={contract.id} saleId={singleSale?.id} />}
          {/* Çoklu para birimi: "Kuru düzenle" — yalnız EUR dışı sözleşmede. */}
          {canManage && contract.currency !== "EUR" && (
            <ContractRateDialog
              contractId={contract.id}
              currency={contract.currency}
              contractDate={contract.contractDate}
              saleTotal={sales.reduce((sum, s) => sum + Number(s.salePrice), 0)}
              currentRateLabel={formatRate(Number(contract.eurRate), contract.currency)}
              currentSource={contract.rateSource}
            />
          )}
          {/* Çoklu para birimi: "Para birimini değiştir" — seçici açıkken (commit 10). */}
          {canManage && CONTRACT_CURRENCY_SELECTION_ENABLED && (
            <ContractCurrencyDialog
              contractId={contract.id}
              currency={contract.currency}
              contractDate={contract.contractDate}
            />
          )}
          {canManage && (
            <CancelContractButton
              contractId={contract.id}
              contractNumber={contract.contractNumber}
              apartmentCount={sales.length}
            />
          )}
        </div>
      </FadeIn>

      {/* Buyers */}
      <section className="card-surface p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
          <Users className="h-4 w-4" />
          Alıcılar
        </h2>
        <div className="flex flex-wrap gap-2">
          {buyers.map((b) => {
            // v2: ownership is contract-level (uniform) — show the % on every chip.
            const pct = contractBuyerRows.find((x) => x.customerId === b.id)?.percent;
            return (
              <Link
                key={b.id}
                href={`/tanimlar/musteriler/${b.id}`}
                className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 px-3 py-1 text-sm font-medium hover:bg-muted"
              >
                {b.name}
                {pct != null && <span className="text-xs text-muted-foreground">%{pct}</span>}
              </Link>
            );
          })}
        </div>
        {!isSingle && (
          <p className="mt-2 text-xs text-muted-foreground">
            Alıcılar sözleşme genelidir — sözleşmedeki tüm dairelere aynı alıcılar uygulanır.
          </p>
        )}
      </section>

      <ContractSalesReps
        contractId={contract.id}
        initial={toSalesRepPeople(contract.initialSalesReps)}
        current={toSalesRepPeople(contract.currentSalesReps)}
        history={contract.salesRepHistory.map((h) => ({
          id: h.id,
          userName: h.userName,
          action: h.action,
          changedByName: h.changedByName,
          changedAt: h.changedAt.toISOString(),
        }))}
        activeUsers={activeUsers}
        canWrite={canSalesRep}
      />

      {/* Daireler — UNIFORM full-width accordion list for every contract (1 or
          many daireler look structurally identical: same card, same collapse/
          expand). Collapsed shows only Proje · Daire No · Satış Fiyatı + status;
          expanded reveals the SaleCard (Temel Bilgiler + Satış Kanalı/Acente, çok
          dairelide daire Fiyat Özeti, Ek İşler, Daire Özellikleri, Site
          Özellikleri, Masraf Kalemleri, Düzenle). Taksit Planı / Tahsilatlar /
          Komisyon tabloları bu bölümde DEĞİL — aşağıda, sayfada. A single-apartment
          contract defaults to expanded. */}
      <section className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Daireler ({saleViews.length})
        </h2>
        <div className="space-y-3">
          {saleViews.map((v) => (
            <ApartmentAccordion
              key={v.id}
              defaultOpen={isSingle}
              left={
                <>
                  <div className="icon-chip">
                    <Building2 className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <span className="min-w-0 truncate font-heading text-sm font-semibold tracking-[-0.01em] text-foreground">
                    {v.projectName} · Daire {v.unitNo}
                  </span>
                </>
              }
              right={
                <>
                  <Money value={v.salePrice} currency={currency} className="text-sm font-semibold" />
                  <Badge variant={v.status === "AKTIF" ? "success" : "danger"}>
                    {v.status === "AKTIF" ? "Aktif" : "İptal"}
                  </Badge>
                </>
              }
            >
              {/* Expanded detail — the full interactive SaleCard for this daire
                  (already includes Daire Özellikleri [editable], Site Özellikleri
                  [read-only, from Project], and daire-specific Masraf Kalemleri).
                  Single-apartment: the plain Fiyat Özeti box is hidden here because
                  the contract-level D2 PriceSummaryD2 below shows this sale's figures. */}
              <SaleCard saleId={v.id} showPriceSummary={!isSingle} />
            </ApartmentAccordion>
          ))}
        </div>
      </section>

      {/* Fiyat özeti — D2 tasarımı (dikey şelale · tahsilat halkası · yeşil panel).
          Çok-daireli sözleşmede "Genel Toplam" (Σ daireler), tek-daireli sözleşmede
          "Fiyat Özeti" başlığıyla AYNI bileşen o tek satışın rakamlarıyla gösterilir.
          Tek-daire her zaman DAIRE_BAZLI + tek satış olduğundan sözleşme-seviyesi
          toplamlar (totals / contractCollected / contractRemaining / collectedPercent)
          zaten o satışın değerlerine eşittir. Tek-dairede SaleCard'ın düz Fiyat Özeti
          bloğu gizlenir (showPriceSummary={false}), böylece tekrar oluşmaz. */}
      <PriceSummaryD2
        title={isSingle ? "Fiyat Özeti" : "Genel Toplam"}
        pricing={pricingTotals}
        extraWorks={totals.extraWorks}
        collected={contractCollected}
        remaining={contractRemaining}
        remainingEur={toEur(contractRemaining, eurRate)}
        collectedPercent={collectedPercent}
        currency={currency}
      />

      {/* Ödeme tabloları — ortak bileşenler (payment-tables/), her sözleşme
          türünde aynı kolonlar/hizalama/boş durum/alt özet:
          - ORTAK: Ortak Taksit Planı + Ortak Tahsilatlar (sözleşme seviyesi; daire
            tahsilatı YOK), Daire Bazlı Tahsilat (Tahmini), sonra acenteli
            dairelerin Komisyon tabloları.
          - Daire Bazlı tek daire: üç tablo doğrudan sayfada.
          - Daire Bazlı çok daire: her daire başlığı altında üç tablo. */}
      {isOrtak ? (
        <>
          <InstallmentPlanTable
            title="Ortak Taksit Planı"
            rows={shared.rows}
            currency={currency}
            eurRate={eurRate}
            emptyDescription="Bu sözleşme için ortak taksit planı tanımlanmamış."
          />
          <CollectionsTable
            title="Ortak Tahsilatlar"
            target={{ contractId: contract.id }}
            rows={contract.collections.map(toCollectionRow)}
            currency={currency}
            eurRate={eurRate}
            canEdit={canPay}
            totals={sharedTotals}
            emptyDescription="Bu sözleşme için kaydedilmiş bir ortak tahsilat bulunmuyor."
          />
          {/* ORTAK — daire bazlı tahsilat dağılımı (SALT BİLGİ, hesaplanan). Ortak
              tahsilat tek listede tutulur; burada dairelerin satış fiyatı oranına
              göre TAHMİNİ dağıtım gösterilir. Hiçbir DB alanı oluşturulmaz. */}
          {sales.length > 1 && (
            <section className="card-surface p-4">
              <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-foreground">
                <Layers className="h-4 w-4" />
                Daire Bazlı Tahsilat (Tahmini)
              </h2>
              <p className="mb-3 text-xs text-muted-foreground">
                Ortak tahsilat, dairelerin satış fiyatı oranına göre hesaplanmıştır —
                yalnızca bilgi amaçlıdır, resmi bir dağıtım değildir.
              </p>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Daire</TableHead>
                      <TableHead className="text-right">Satış Fiyatı</TableHead>
                      <TableHead className="text-right">Pay</TableHead>
                      <TableHead className="text-right">Tahmini Tahsilat</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {saleViews.map((v) => {
                      const ratio = totalSale > 0 ? v.salePrice / totalSale : 0;
                      return (
                        <TableRow key={v.id}>
                          <TableCell>
                            {v.projectName} · {v.unitNo}
                          </TableCell>
                          <TableCell className="text-right">
                            <MoneyWithEur value={v.salePrice} currency={currency} eur={saleEurById.get(v.id)} />
                          </TableCell>
                          <TableCell className="text-right">
                            %{(ratio * 100).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}
                          </TableCell>
                          <TableCell className="text-right">
                            <MoneyWithEur
                              value={ratio * contractCollected}
                              currency={currency}
                              eur={toEur(ratio * contractCollected, eurRate)}
                            />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </section>
          )}
          {salePayments
            .filter((p) => p.isAgent)
            .map((p) => (
              <CommissionPaymentsTable
                key={p.saleId}
                title={isSingle ? "Komisyon" : `Komisyon — ${p.heading}`}
                saleId={p.saleId}
                rows={p.commissions}
                currency={currency}
                eurRate={eurRate}
                canEdit={p.canEdit}
                totals={p.commissionTotals}
              />
            ))}
        </>
      ) : (
        salePayments.map((p) => {
          const tables = (
            <>
              <InstallmentPlanTable
                rows={p.installments}
                currency={currency}
                eurRate={eurRate}
                emptyDescription="Bu daire için taksit planı tanımlanmamış."
              />
              <CollectionsTable
                target={{ saleId: p.saleId }}
                rows={p.collections}
                currency={currency}
                eurRate={eurRate}
                canEdit={p.canEdit}
                totals={p.collectionTotals}
                emptyDescription="Bu daire için kaydedilmiş bir tahsilat bulunmuyor."
              />
              {p.isAgent && (
                <CommissionPaymentsTable
                  saleId={p.saleId}
                  rows={p.commissions}
                  currency={currency}
                  eurRate={eurRate}
                  canEdit={p.canEdit}
                  totals={p.commissionTotals}
                />
              )}
            </>
          );
          if (isSingle) return <div key={p.saleId} className="space-y-4">{tables}</div>;
          return (
            <section key={p.saleId} className="space-y-3">
              <h2 className="flex items-center gap-2 pt-2 font-heading text-base font-semibold tracking-[-0.01em] text-foreground">
                <span className="icon-chip">
                  <Building2 className="h-4 w-4 text-muted-foreground" />
                </span>
                {p.heading}
                {p.cancelled && <Badge variant="danger">İptal</Badge>}
              </h2>
              {tables}
            </section>
          );
        })
      )}

      {/* Sözleşme Notu — note.add tüm rollerde; iptal edilmiş sözleşmede de açık. */}
      <ContractNotes
        contractId={contract.id}
        notes={contract.notes.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() }))}
        canNote={can(user.role, "note.add")}
      />

      {/* Sözleşme Geçmişi */}
      <section className="card-surface p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
          <FileText className="h-4 w-4" />
          Sözleşme Geçmişi
        </h2>
        {history.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="Henüz sözleşme oluşturulmadı"
            description={
              canWord
                ? 'Yukarıdaki "Sözleşme Oluştur" ile bu sözleşme için bir Word belgesi oluşturabilirsiniz.'
                : "Bu sözleşme için henüz bir belge oluşturulmamış."
            }
          />
        ) : (
          <ul className="space-y-2">
            {history.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="truncate text-sm font-medium">{c.fileName}</span>
                    {c.bundled && (
                      <Badge variant="secondary" className="shrink-0">
                        Toplu Sözleşme
                      </Badge>
                    )}
                    {c.language && (
                      <Badge variant="outline" className="shrink-0">
                        {CONTRACT_LANGUAGE_LABELS[c.language]}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {c.generatedAt.toLocaleString("tr-TR")} • {c.generatedByName}
                  </p>
                </div>
                {c.downloadUrl ? (
                  <a href={c.downloadUrl} target="_blank" rel="noopener noreferrer">
                    <Button variant="outline" size="sm">
                      <Download className="h-4 w-4" />
                      İndir
                    </Button>
                  </a>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Dosya görüntülenemedi (depolama yapılandırması).
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* İmzalı Sözleşme — ıslak imzalı sözleşmenin taranmış PDF'i. Her yükleme ayrı
          bir kayıt (üzerine yazma yok); Sözleşme Geçmişi ile aynı liste deseni. */}
      <section className="card-surface p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <FileCheck className="h-4 w-4" />
            İmzalı Sözleşme
          </h2>
          {canUploadSigned && <SignedContractUploadButton contractId={contract.id} />}
        </div>
        {signedUploads.length === 0 ? (
          <EmptyState
            icon={FileCheck}
            title="Henüz imzalı sözleşme yüklenmedi"
            description={
              canUploadSigned
                ? "Islak imzalı sözleşmeyi tarayıp PDF olarak yükleyebilirsiniz (maksimum 10 MB)."
                : "Bu sözleşme için yüklenmiş bir imzalı sözleşme yok."
            }
          />
        ) : (
          <ul className="space-y-2">
            {signedUploads.map((u) => (
              <li
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <FileCheck className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="truncate text-sm font-medium">{u.fileName}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {u.uploadedAt.toLocaleString("tr-TR")} • {u.uploadedByName}
                  </p>
                </div>
                {u.downloadUrl ? (
                  <a href={u.downloadUrl} target="_blank" rel="noopener noreferrer">
                    <Button variant="outline" size="sm">
                      <Download className="h-4 w-4" />
                      Görüntüle / İndir
                    </Button>
                  </a>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Dosya görüntülenemedi (depolama yapılandırması).
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
