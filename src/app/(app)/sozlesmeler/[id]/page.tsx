import { notFound } from "next/navigation";
import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { Download, FileText, Layers, Users } from "lucide-react";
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

  // Per-sale figures + contract totals.
  const saleViews = sales.map((s) => {
    const salePrice = Number(s.salePriceEur);
    const collected = s.collections.reduce((sum, c) => sum + Number(c.amountEur), 0);
    return {
      id: s.id,
      unitNo: s.apartment.unitNo,
      type: s.apartment.type,
      projectName: s.project.name,
      status: s.status,
      salePrice,
      commission: s.salesChannel === "ACENTE_ILE" ? Number(s.commissionAmountEur) : 0,
      collected,
      remaining: salePrice - collected,
      collectedPercent: salePrice > 0 ? Math.round((collected / salePrice) * 100) : 0,
      buyers: contractBuyerRows,
    };
  });
  const totalSale = saleViews.reduce((s, v) => s + v.salePrice, 0);
  const totalCommission = saleViews.reduce((s, v) => s + v.commission, 0);
  const totalCollected = saleViews.reduce((s, v) => s + v.collected, 0);
  const totalRemaining = totalSale - totalCollected;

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
          <h2 className="mb-3 text-sm font-semibold text-foreground">Daireler</h2>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Daire No</TableHead>
                  <TableHead>Tip</TableHead>
                  <TableHead>Alıcı(lar)</TableHead>
                  <TableHead className="text-right">Satış Fiyatı</TableHead>
                  <TableHead className="text-right">Komisyon</TableHead>
                  <TableHead className="text-right">Tahsilat %</TableHead>
                  <TableHead className="text-right">Kalan</TableHead>
                  <TableHead>Durum</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {saleViews.map((v) => (
                  <TableRow key={v.id} className="cursor-pointer">
                    <TableCell>
                      <Link href={`/satislar/${v.id}`} className="font-medium hover:underline">
                        {v.unitNo}
                      </Link>
                    </TableCell>
                    <TableCell>{v.type}</TableCell>
                    <TableCell className="text-sm">
                      {v.buyers.map((b, i) => (
                        <span key={b.customerId}>
                          {i > 0 && ", "}
                          {b.name} <span className="text-muted-foreground">%{b.percent}</span>
                        </span>
                      ))}
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={v.salePrice} />
                    </TableCell>
                    <TableCell className="text-right">
                      {v.commission > 0 ? <Money value={v.commission} /> : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">%{v.collectedPercent}</TableCell>
                    <TableCell className="text-right">
                      <Money value={v.remaining} />
                    </TableCell>
                    <TableCell>
                      <Badge variant={v.status === "AKTIF" ? "success" : "danger"}>
                        {v.status === "AKTIF" ? "Aktif" : "İptal"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      )}

      {/* Financial summary */}
      <section className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-foreground">Sözleşme Finansalları</h2>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div className="rounded-lg border bg-muted/20 p-3">
            <dt className="text-xs text-muted-foreground">Toplam Satış</dt>
            <dd className="mt-1 font-semibold"><Money value={totalSale} /></dd>
          </div>
          <div className="rounded-lg border bg-muted/20 p-3">
            <dt className="text-xs text-muted-foreground">Toplam Komisyon</dt>
            <dd className="mt-1 font-semibold"><Money value={totalCommission} /></dd>
          </div>
          <div className="rounded-lg border bg-muted/20 p-3">
            <dt className="text-xs text-muted-foreground">Toplam Tahsilat</dt>
            <dd className="mt-1 font-semibold"><Money value={totalCollected} /></dd>
          </div>
          <div className="rounded-lg border bg-muted/20 p-3">
            <dt className="text-xs text-muted-foreground">Kalan Bakiye</dt>
            <dd className="mt-1 font-semibold"><Money value={totalRemaining} /></dd>
          </div>
        </dl>

        {contract.paymentEntryMode === "ORTAK" && contract.installments.length > 0 && (
          <div className="mt-4">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-medium text-foreground">
              <Layers className="h-4 w-4" />
              Ortak Taksit Planı
            </h3>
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
          </div>
        )}
      </section>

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
