import { notFound } from "next/navigation";
import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { Ban, Building2, Download, FileText, Layers, Users, Wallet } from "lucide-react";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { getPresignedDownloadUrl } from "@/lib/storage";
import { collectMissingContractFields } from "@/lib/contract/fill";
import { Money } from "@/components/ui/money";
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
import { CONTRACT_PAYMENT_MODE_LABELS, PAYMENT_METHOD_LABELS } from "@/lib/labels";
import {
  computeInstallmentAllocations,
  INSTALLMENT_STATUS_LABELS,
  type InstallmentStatus,
} from "@/lib/installment-status";
import { SaleCard } from "../../satislar/[id]/sale-card";
import { GenerateContractButton } from "../../satislar/[id]/generate-contract-button";
import { ContractEditDialog } from "../../satislar/contract-edit-dialog";
import { BundledContractButton } from "../../tanimlar/musteriler/[id]/bundled-contract-button";
import { ContractCollectionButton } from "./contract-collection-button";
import { ApartmentAccordion } from "./apartment-accordion";
import { CancelContractButton } from "./cancel-contract-button";

export const dynamic = "force-dynamic";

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
  salesManager: { select: { name: true } },
  companyAuthority: { select: { name: true } },
  installments: { orderBy: { installmentNo: "asc" } },
  collections: { select: { amountEur: true } },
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

async function safePresign(key: string | null): Promise<string | null> {
  if (!key) return null;
  try {
    return await getPresignedDownloadUrl(key);
  } catch {
    return null;
  }
}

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
  const user = await requireUserPage();
  const { id } = await params;

  const contract = await prisma.contract.findFirst({
    where: { id, companyId: user.companyId },
    include: {
      // Faz 5c: cancelledAt/By drive the read-only (archived) state.
      cancelledBy: { select: { name: true } },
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
      // listed in the "Ortak Tahsilat Listesi" section below.
      collections: {
        orderBy: { collectionDate: "desc" },
        select: {
          id: true,
          collectionDate: true,
          amountEur: true,
          originalAmount: true,
          originalCurrency: true,
          paymentMethod: true,
        },
      },
      sales: { orderBy: { createdAt: "asc" }, include: CONTRACT_SALE_INCLUDE },
    },
  });
  if (!contract) notFound();

  // GEÇİCİ (2026-09-11): SATIS de düzenleyebilir (FINANS ile eşit, kullanıcı kararı);
  // YONETICI salt-okunur. KALICI hâlde: user.role === "FINANS". bkz. CLAUDE.md "Roles".
  const canEdit = user.role !== "YONETICI";
  // Faz 5c: a cancelled contract is read-only (archive). canEdit gates FINANS
  // write access; canWrite additionally requires the contract NOT be cancelled.
  const isCancelled = contract.cancelledAt != null;
  const canWrite = canEdit && !isCancelled;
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
    const listPrice = Number(s.listPriceEur);
    const discountTotal =
      Number(s.companyDiscountEur) + Number(s.agentCommissionDiscountEur);
    const salePrice = Number(s.salePriceEur);
    const commission = isAgent ? Number(s.commissionAmountEur) : 0;
    const basePrice = Number(s.basePriceEur);
    const extraWorks = Number(s.extraWorksAmountEur);
    const penalty =
      s.deliveryDelayPenaltyEur != null ? Number(s.deliveryDelayPenaltyEur) : 0;
    const collected = s.collections.reduce((sum, c) => sum + Number(c.amountEur), 0);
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
      listPrice,
      discountTotal,
      salePrice,
      commission,
      basePrice,
      extraWorks,
      penalty,
      collected,
      remaining: salePrice - collected,
      collectedPercent: salePrice > 0 ? Math.round((collected / salePrice) * 100) : 0,
    };
  });
  // Genel Toplam — Σ across every apartment for each financial field.
  const totals = saleViews.reduce(
    (acc, v) => ({
      list: acc.list + v.listPrice,
      discount: acc.discount + v.discountTotal,
      sale: acc.sale + v.salePrice,
      commission: acc.commission + v.commission,
      base: acc.base + v.basePrice,
      extraWorks: acc.extraWorks + v.extraWorks,
      penalty: acc.penalty + v.penalty,
      collected: acc.collected + v.collected,
    }),
    { list: 0, discount: 0, sale: 0, commission: 0, base: 0, extraWorks: 0, penalty: 0, collected: 0 }
  );
  const totalSale = totals.sale;
  // Contract-level collected is mode-aware: DAIRE_BAZLI sums each daire's own
  // collections; ORTAK reads the single shared list on the Contract (per-daire
  // collections are empty there). This keeps Toplam Tahsilat/Kalan correct for
  // every mode (Part E).
  const isOrtak = contract.paymentEntryMode === "ORTAK";
  const sharedCollected = contract.collections.reduce(
    (sum, c) => sum + Number(c.amountEur),
    0
  );
  const contractCollected = isOrtak ? sharedCollected : totals.collected;
  // Fazla ödeme durumunda negatif "kalan" göstermeyiz; fazlalık ayrı bir satırda
  // (Fazla Ödeme) yüzeye çıkar (bkz. contractOverpayment).
  const contractRemaining = Math.max(0, totalSale - contractCollected);
  // Genel Toplam tahsilat halkası (D2 tasarımı): yüzde + SVG dash geometrisi.
  const collectedPercent =
    totalSale > 0 ? Math.min(100, Math.round((contractCollected / totalSale) * 100)) : 0;
  const RING_CIRCUMFERENCE = 2 * Math.PI * 55; // r=55
  const ringOffset =
    RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(100, collectedPercent)) / 100);

  // FIFO taksit dağıtımı (compute-on-read). ORTAK'ta tek paylaşımlı plan +
  // paylaşımlı tahsilat; DAIRE_BAZLI'de her satışın kendi planı. Buradan
  // taksit-başına durum/kalan + sözleşme seviyesi Fazla Ödeme çıkar.
  const sharedAllocation = computeInstallmentAllocations(
    contract.installments.map((i) => ({
      id: i.id,
      dueDate: i.dueDate,
      amountEur: Number(i.amountEur),
      installmentNo: i.installmentNo,
    })),
    sharedCollected
  );
  const contractOverpayment = isOrtak
    ? sharedAllocation.totalOverpayment
    : sales.reduce((sum, s) => {
        const collected = s.collections.reduce((x, c) => x + Number(c.amountEur), 0);
        const alloc = computeInstallmentAllocations(
          s.installments.map((i) => ({
            id: i.id,
            dueDate: i.dueDate,
            amountEur: Number(i.amountEur),
            installmentNo: i.installmentNo,
          })),
          collected
        );
        return sum + alloc.totalOverpayment;
      }, 0);
  const ortakBadgeVariant = (status: InstallmentStatus) =>
    status === "ODENDI"
      ? "success"
      : status === "KISMI_ODENDI"
        ? "warning"
        : status === "GECIKMIS" || status === "KISMI_ODENDI_GECIKMIS"
          ? "danger"
          : "neutral";

  // Apartments offered by the contract-level "Tahsilat Ekle" picker (AKTIF only —
  // a cancelled sale takes no new collection).
  const collectableApartments = sales
    .filter((s) => s.status === "AKTIF")
    .map((s) => ({
      saleId: s.id,
      label: `${s.project.name} — Daire ${s.apartment.unitNo}`,
    }));

  // Sözleşme Geçmişi — generated documents tagged with this contract.
  const generated = await prisma.generatedContract.findMany({
    where: { contractId: id },
    orderBy: { generatedAt: "desc" },
    select: { id: true, saleId: true, fileKey: true, fileName: true, generatedAt: true, generatedByName: true },
  });
  const history = await Promise.all(
    generated.map(async (g) => ({
      id: g.id,
      fileName: g.fileName,
      generatedAt: g.generatedAt,
      generatedByName: g.generatedByName,
      bundled: g.saleId === null,
      downloadUrl: await safePresign(g.fileKey),
    }))
  );

  // Generation button data. Single-apartment → TEKLI (generateContract); multi → TOPLU (bundled).
  const templateType = isSingle ? "TEKLI" : "TOPLU";
  const activeTemplateCount = await prisma.contractTemplate.count({
    where: { companyId: user.companyId, type: templateType, isActive: true },
  });
  const hasTemplate = activeTemplateCount > 0;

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
            <Money value={totalSale} className="text-2xl font-semibold tracking-tight" />
            {/* Contract-level tahsilat/kalan — always visible regardless of
                mode/count or the accordion state (Part E). */}
            <p className="text-xs text-muted-foreground">
              Tahsilat: <Money value={contractCollected} /> · Kalan:{" "}
              <Money value={contractRemaining} />
            </p>
            {contractOverpayment > 0 && (
              <p className="text-xs font-medium text-warning-text">
                Fazla Ödeme: <Money value={contractOverpayment} />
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
          {canWrite &&
            (isSingle && singleSale ? (
              <GenerateContractButton
                saleId={singleSale.id}
                hasTemplate={hasTemplate}
                missingFields={collectMissingContractFields(singleSale)}
                priorCount={history.length}
                latestGeneratedAt={generated[0] ? generated[0].generatedAt.toISOString() : null}
              />
            ) : (
              <BundledContractButton
                customerId={primaryBuyerId}
                sales={bundledSales}
                hasTemplate={hasTemplate}
                contractId={contract.id}
                triggerLabel="Sözleşme Oluştur"
              />
            ))}
          {/* Müşteri Fişi — read-only, always available (even for cancelled). */}
          <a href={`/api/sozlesmeler/${contract.id}/musteri-fisi`}>
            <Button variant="outline">
              <Download className="h-4 w-4" />
              Müşteri Fişi İndir
            </Button>
          </a>
          {canWrite && (isOrtak || collectableApartments.length > 0) && (
            <ContractCollectionButton
              contractId={contract.id}
              isOrtak={isOrtak}
              apartments={collectableApartments}
            />
          )}
          {canWrite && (
            <ContractEditDialog contractId={contract.id} saleId={singleSale?.id} />
          )}
          {canWrite && (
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

      {/* Daireler — UNIFORM full-width accordion list for every contract (1 or
          many daireler look structurally identical: same card, same collapse/
          expand). Collapsed shows only Proje · Daire No · Satış Fiyatı + status;
          expanded reveals the full interactive SaleCard (tahsilat, komisyon,
          ek-iş, masraf, Daire Özellikleri, Site Özellikleri, Düzenle, İptal). A
          single-apartment contract defaults to expanded (nothing else to browse). */}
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
                  <Money value={v.salePrice} className="text-sm font-semibold" />
                  <Badge variant={v.status === "AKTIF" ? "success" : "danger"}>
                    {v.status === "AKTIF" ? "Aktif" : "İptal"}
                  </Badge>
                </>
              }
            >
              {/* Expanded detail — the full interactive SaleCard for this daire
                  (already includes Daire Özellikleri [editable], Site Özellikleri
                  [read-only, from Project], and daire-specific Masraf Kalemleri). */}
              <SaleCard saleId={v.id} />
            </ApartmentAccordion>
          ))}
        </div>
      </section>

      {/* Genel Toplam — only for multi-apartment contracts (Σ across daireler). A
          single-apartment contract shows its figures in the SaleCard above (and
          the header strip carries contract-level tahsilat/kalan for all modes). */}
      {!isSingle && (
        <section className="card-surface p-4">
          <h2 className="mb-4 text-sm font-semibold text-foreground">Genel Toplam</h2>
          {/* D2 tasarımı — üç sütun: dikey şelale (fiyat oluşumu) · tam tahsilat
              halkası · yeşil tahsilat paneli. Şelale toplamlarla tutarlıdır
              (Liste − İndirim = Satış − Komisyon = Net; Ek İşler ayrı kalem). */}
          <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[1fr_auto_1fr]">
            {/* Sol: dikey şelale akışı */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm">
                <span className="text-muted-foreground">Liste Fiyatı</span>
                <Money value={totals.list} />
              </div>
              <div className="flex items-center justify-between px-3 py-0.5 text-xs text-muted-foreground">
                <span>− İndirim</span>
                <Money value={totals.discount} className="text-warning-text" />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-primary/10 px-3 py-2 text-sm font-semibold">
                <span>Satış Fiyatı</span>
                <Money value={totals.sale} className="text-primary" />
              </div>
              <div className="flex items-center justify-between px-3 py-0.5 text-xs text-muted-foreground">
                <span>− Komisyon</span>
                <Money value={totals.commission} className="text-warning-text" />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-dashed border-border px-3 py-2 text-sm font-semibold">
                <span>Net Fiyat</span>
                <Money value={totals.base} />
              </div>
              <div className="flex items-center justify-between px-3 py-0.5 text-xs text-muted-foreground">
                <span>+ Ek İşler (ayrı)</span>
                <Money value={totals.extraWorks} className="text-success-text" />
              </div>
            </div>

            {/* Merkez: tam tahsilat halkası */}
            <div className="flex flex-col items-center justify-center">
              <div className="relative h-32 w-32">
                <svg className="h-32 w-32 -rotate-90" viewBox="0 0 130 130">
                  <circle
                    cx="65"
                    cy="65"
                    r="55"
                    fill="none"
                    strokeWidth="12"
                    stroke="currentColor"
                    className="text-muted-foreground/20"
                  />
                  <circle
                    cx="65"
                    cy="65"
                    r="55"
                    fill="none"
                    strokeWidth="12"
                    strokeLinecap="round"
                    stroke="currentColor"
                    className="text-primary"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={ringOffset}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-bold text-foreground">%{collectedPercent}</span>
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    Tahsilat
                  </span>
                </div>
              </div>
            </div>

            {/* Sağ: yeşil tahsilat paneli */}
            <div className="grid content-center gap-2.5 rounded-xl border border-success-border bg-success-bg p-4">
              <div className="rounded-lg bg-card p-3">
                <div className="text-xs text-muted-foreground">Toplam Tahsilat</div>
                <div className="mt-1 font-semibold text-success-text">
                  <Money value={contractCollected} />
                </div>
              </div>
              <div className="rounded-lg bg-card p-3">
                <div className="text-xs text-muted-foreground">Kalan Bakiye</div>
                <div className="mt-1 font-semibold">
                  <Money value={contractRemaining} />
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Ortak Taksit Planı — ORTAK-mode contracts only (one shared schedule on the
          Contract). DAIRE_BAZLI plans live per apartment on each Satış Kartı. */}
      {contract.paymentEntryMode === "ORTAK" && contract.installments.length > 0 && (
        <section className="card-surface p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
            <Layers className="h-4 w-4" />
            Ortak Taksit Planı
          </h2>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">No</TableHead>
                  <TableHead>Vade Tarihi</TableHead>
                  <TableHead className="text-right">Tutar</TableHead>
                  <TableHead className="text-right">Kalan</TableHead>
                  <TableHead>Durum</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {contract.installments.map((inst) => {
                  const a = sharedAllocation.byId[inst.id];
                  const status = a?.status ?? "BEKLIYOR";
                  const remaining = a?.remaining ?? Number(inst.amountEur);
                  return (
                    <TableRow key={inst.id}>
                      <TableCell className="text-muted-foreground">{inst.installmentNo}</TableCell>
                      <TableCell>{inst.dueDate.toLocaleDateString("tr-TR")}</TableCell>
                      <TableCell className="text-right">
                        <Money value={Number(inst.amountEur)} />
                      </TableCell>
                      <TableCell className="text-right">
                        {remaining <= 0 ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          <Money value={remaining} />
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={ortakBadgeVariant(status)}>
                          {INSTALLMENT_STATUS_LABELS[status]}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </section>
      )}

      {/* Ortak Tahsilat Listesi — ORTAK sözleşmenin gerçek contract.collections
          kayıtları (tek liste). Ortak Taksit Planı ile daire-bazlı tahmini dağıtım
          kartı arasında konumlanır. */}
      {isOrtak && contract.collections.length > 0 && (
        <section className="card-surface p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
            <Wallet className="h-4 w-4" />
            Ortak Tahsilat Listesi
          </h2>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tarih</TableHead>
                  <TableHead className="text-right">Tutar</TableHead>
                  <TableHead>Ödeme Yöntemi</TableHead>
                  <TableHead className="text-right">EUR Karşılığı</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {contract.collections.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>{c.collectionDate.toLocaleDateString("tr-TR")}</TableCell>
                    <TableCell className="text-right">
                      {Number(c.originalAmount).toLocaleString("tr-TR")} {c.originalCurrency}
                    </TableCell>
                    <TableCell>
                      {PAYMENT_METHOD_LABELS[c.paymentMethod] ?? c.paymentMethod}
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={Number(c.amountEur)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      )}

      {/* ORTAK — daire bazlı tahsilat dağılımı (SALT BİLGİ, hesaplanan). Ortak
          tahsilat tek listede tutulur; burada dairelerin satış fiyatı oranına
          göre TAHMİNİ dağıtım gösterilir. Hiçbir DB alanı oluşturulmaz. */}
      {isOrtak && sales.length > 1 && (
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
                        <Money value={v.salePrice} />
                      </TableCell>
                      <TableCell className="text-right">
                        %{(ratio * 100).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={ratio * contractCollected} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </section>
      )}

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
              canEdit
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
    </div>
  );
}
