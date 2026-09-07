import { notFound } from "next/navigation";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Prisma } from "@/generated/prisma/client";
import { Building2, Download, FileText, Layers, Users } from "lucide-react";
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
import { CONTRACT_PAYMENT_MODE_LABELS } from "@/lib/labels";
import { SaleCard } from "../../satislar/[id]/sale-card";
import { GenerateContractButton } from "../../satislar/[id]/generate-contract-button";
import { ContractEditDialog } from "../../satislar/contract-edit-dialog";
import { BundledContractButton } from "../../tanimlar/musteriler/[id]/bundled-contract-button";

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

// One label/value row inside a daire block's 2-column detail grid — mirrors the
// Field used by the Satış Kartı (sale-card.tsx) so the layout reads identically.
function Field({
  label,
  value,
  strong,
}: {
  label: string;
  value: ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border/60 py-2 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd
        className={
          "min-w-0 truncate text-right " + (strong ? "font-semibold" : "font-medium")
        }
      >
        {value}
      </dd>
    </div>
  );
}

// A single boxed figure inside the contract-level Genel Toplam grid.
function TotalCard({
  label,
  value,
  strong,
}: {
  label: string;
  value: number;
  strong?: boolean;
}) {
  return (
    <div
      className={"rounded-lg border bg-muted/20 p-3" + (strong ? " border-primary/30" : "")}
    >
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-semibold">
        <Money value={value} />
      </dd>
    </div>
  );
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
      sales: { orderBy: { createdAt: "asc" }, include: CONTRACT_SALE_INCLUDE },
    },
  });
  if (!contract) notFound();

  const canEdit = user.role === "FINANS";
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
  const totalRemaining = totals.sale - totals.collected;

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
            <Badge variant="outline">
              {CONTRACT_PAYMENT_MODE_LABELS[contract.paymentEntryMode] ?? contract.paymentEntryMode}
            </Badge>
          </div>
        </div>

        {/* Action row */}
        <div className="mt-4 flex flex-col gap-2 [&_a]:w-full [&_button]:w-full sm:flex-row sm:flex-wrap sm:items-center sm:[&_a]:w-auto sm:[&_button]:w-auto">
          {canEdit &&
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
          <a href={`/api/sozlesmeler/${contract.id}/musteri-fisi`}>
            <Button variant="outline">
              <Download className="h-4 w-4" />
              Müşteri Fişi İndir
            </Button>
          </a>
          {canEdit && (
            <ContractEditDialog contractId={contract.id} saleId={singleSale?.id} />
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

      {/* Adaptive body */}
      {isSingle && singleSale ? (
        <SaleCard saleId={singleSale.id} />
      ) : (
        <section className="card-surface p-4">
          <h2 className="mb-3 text-sm font-semibold text-foreground">
            Daireler ({saleViews.length})
          </h2>
          {/* Each apartment's full content in its own block — the same 2-column
              detail grid the Satış/Daire Kartı uses; blocks sit 2-per-row (side by
              side for 2, wrapping to a new row from the 3rd apartment onward). */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {saleViews.map((v) => (
              <div
                key={v.id}
                className="flex flex-col rounded-lg border border-border/60 bg-muted/10 p-4"
              >
                {/* Block header */}
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="icon-chip">
                      <Building2 className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <div className="min-w-0">
                      <Link
                        href={`/satislar/${v.id}`}
                        className="block truncate font-heading text-sm font-semibold tracking-[-0.01em] text-foreground hover:underline"
                      >
                        {v.projectName} · Daire {v.unitNo}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">{v.type}</p>
                    </div>
                  </div>
                  <Badge variant={v.status === "AKTIF" ? "success" : "danger"}>
                    {v.status === "AKTIF" ? "Aktif" : "İptal"}
                  </Badge>
                </div>

                {/* Daire bilgileri (canonical Daire Kartı field set) */}
                <dl className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                  <Field label="Daire No" value={v.unitNo} />
                  <Field label="Kat" value={String(v.floor)} />
                  <Field label="Tip" value={v.type} />
                  <Field label="Cephe" value={v.orientation ?? "—"} />
                  <Field label="Brüt m²" value={v.areaM2.toString()} />
                  <Field
                    label="Net m²"
                    value={v.netAreaM2 != null ? v.netAreaM2.toString() : "—"}
                  />
                  <Field
                    label="Banyo"
                    value={v.bathroomCount != null ? String(v.bathroomCount) : "—"}
                  />
                  <Field
                    label="Balkon"
                    value={v.balconyCount != null ? String(v.balconyCount) : "—"}
                  />
                </dl>

                {/* Fiyat özeti (per-Sale breakdown) */}
                <h3 className="mt-4 mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Fiyat Özeti
                </h3>
                <dl className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                  <Field label="Liste Fiyatı" value={<Money value={v.listPrice} />} />
                  <Field label="İndirim Tutarı" value={<Money value={v.discountTotal} />} />
                  <Field label="Satış Fiyatı" value={<Money value={v.salePrice} />} strong />
                  {v.isAgent && (
                    <Field label="Komisyon Tutarı" value={<Money value={v.commission} />} />
                  )}
                  <Field label="Net Fiyat" value={<Money value={v.basePrice} />} />
                  <Field
                    label="Teslim Gecikme Cezası"
                    value={v.penalty > 0 ? <Money value={v.penalty} /> : "—"}
                  />
                  <Field
                    label="Ek İşler Tutarı"
                    value={v.extraWorks > 0 ? <Money value={v.extraWorks} /> : "—"}
                  />
                  <Field label="Tahsilat" value={`%${v.collectedPercent}`} />
                  <Field label="Kalan Bakiye" value={<Money value={v.remaining} />} />
                </dl>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Genel Toplam — only for multi-apartment contracts (Σ across daireler). A
          single-apartment contract shows its figures in the SaleCard above, so no
          total box is rendered. */}
      {!isSingle && (
        <section className="card-surface p-4">
          <h2 className="mb-3 text-sm font-semibold text-foreground">Genel Toplam</h2>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-4">
            <TotalCard label="Toplam Liste Fiyatı" value={totals.list} />
            <TotalCard label="Toplam İndirim" value={totals.discount} />
            <TotalCard label="Toplam Satış Fiyatı" value={totals.sale} strong />
            <TotalCard label="Toplam Komisyon" value={totals.commission} />
            <TotalCard label="Toplam Net Fiyat" value={totals.base} />
            <TotalCard label="Toplam Ek İşler" value={totals.extraWorks} />
            <TotalCard label="Toplam Teslim Cezası" value={totals.penalty} />
            <TotalCard label="Toplam Tahsilat" value={totals.collected} />
            <TotalCard label="Kalan Bakiye" value={totalRemaining} strong />
          </dl>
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
                </TableRow>
              </TableHeader>
              <TableBody>
                {contract.installments.map((inst) => (
                  <TableRow key={inst.id}>
                    <TableCell className="text-muted-foreground">{inst.installmentNo}</TableCell>
                    <TableCell>{inst.dueDate.toLocaleDateString("tr-TR")}</TableCell>
                    <TableCell className="text-right">
                      <Money value={Number(inst.amountEur)} />
                    </TableCell>
                  </TableRow>
                ))}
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
