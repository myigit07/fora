import { notFound } from "next/navigation";
import Link from "next/link";
import { Building2, Download, Landmark, FileText, User } from "lucide-react";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { getPresignedDownloadUrl } from "@/lib/storage";
import type { ReactNode } from "react";
import { Money } from "@/components/ui/money";
import { collectMissingContractFields } from "@/lib/contract/fill";
import {
  PAYMENT_METHOD_LABELS,
  SALES_CHANNEL_LABELS,
  EXPENSE_PAYER_LABELS,
} from "@/lib/labels";
import { parseSiteFeatures } from "../../tanimlar/projeler/site-features";
import { parseApartmentFeatures } from "../apartment-features";
import { SaleExpenseItems } from "./sale-expense-items";
import { SaleApartmentFeatures } from "./sale-apartment-features";
import { GenerateContractButton } from "./generate-contract-button";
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
import { CancelSaleButton } from "./cancel-sale-button";
import { SaleFinancials } from "./sale-financials";
import { ExtraWorksDialog } from "./extra-works-dialog";
import { CommissionPaymentDialog } from "./commission-payment-dialog";

export const dynamic = "force-dynamic";

function Field({
  label,
  value,
  strong,
  href,
}: {
  label: string;
  value: ReactNode;
  strong?: boolean;
  href?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border/60 py-2 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd
        className={
          "min-w-0 truncate text-right " + (strong ? "font-semibold" : "font-medium")
        }
      >
        {href ? (
          <Link href={href} className="hover:underline">
            {value}
          </Link>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}

// Presigning throws if R2 is unconfigured or the SDK errors — the page must
// still render without the download link, so failures degrade to null.
async function safePresign(key: string | null): Promise<string | null> {
  if (!key) return null;
  try {
    return await getPresignedDownloadUrl(key);
  } catch {
    return null;
  }
}

export default async function SatisDetayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUserPage();
  const { id } = await params;
  const sale = await prisma.sale.findUnique({
    where: { id },
    include: {
      company: {
        select: {
          name: true,
          address: true,
          contactPhones: true,
          contactEmails: true,
        },
      },
      project: true,
      apartment: true,
      customer: true,
      agent: true,
      salesRep: true,
      salesManager: true,
      companyAuthority: true,
      installments: { orderBy: { installmentNo: "asc" } },
      collections: { orderBy: { collectionDate: "desc" } },
      extraWorksCollections: { orderBy: { collectionDate: "desc" } },
      commissionPayments: { orderBy: { paymentDate: "desc" } },
      expenseItems: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
    },
  });

  if (!sale || sale.companyId !== user.companyId) {
    notFound();
  }

  // Active masraf kalemi + daire özelliği catalogs for the Satış Kartı editors.
  const [expenseOptions, apartmentFeatureOptions] = await Promise.all([
    prisma.expenseItemType.findMany({
      where: { companyId: user.companyId, isActive: true },
      select: { name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.apartmentFeatureOption.findMany({
      where: { companyId: user.companyId, isActive: true },
      select: { name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  const canEdit = user.role === "FINANS";

  // Contract generation (Phase 2). The generate button is FINANS-only (a write
  // action); the history + downloads are visible to every viewer of the sale.
  const [activeTemplateCount, generatedContracts] = await Promise.all([
    prisma.contractTemplate.count({
      where: { companyId: user.companyId, type: "TEKLI", isActive: true },
    }),
    // Both this sale's own single-sale contracts (saleId) AND any bundled (TOPLU)
    // contracts that INCLUDE this sale (via the join table) — the latter also
    // appear here so a viewer sees the multi-apartment contract from any of its
    // apartments. `saleId === null` marks a bundled row (rendered with a badge).
    prisma.generatedContract.findMany({
      where: {
        OR: [{ saleId: sale.id }, { includedSales: { some: { saleId: sale.id } } }],
      },
      orderBy: { generatedAt: "desc" },
      select: {
        id: true,
        saleId: true,
        fileKey: true,
        fileName: true,
        generatedAt: true,
        generatedByName: true,
      },
    }),
  ]);
  const hasActiveTemplate = activeTemplateCount > 0;
  const missingContractFields = collectMissingContractFields(sale);
  const contractHistory = await Promise.all(
    generatedContracts.map(async (g) => ({
      id: g.id,
      fileName: g.fileName,
      generatedAt: g.generatedAt,
      generatedByName: g.generatedByName,
      bundled: g.saleId === null,
      downloadUrl: await safePresign(g.fileKey),
    }))
  );
  const latestGeneratedAt =
    generatedContracts.length > 0 ? generatedContracts[0].generatedAt : null;

  // Read-only pulls from the linked Project (single source of truth).
  const projectSiteFeatures = parseSiteFeatures(sale.project.siteFeatures);
  const saleApartmentFeatures = parseApartmentFeatures(sale.apartmentFeatures);
  const deliveryDelayPenalty =
    sale.deliveryDelayPenaltyEur !== null ? Number(sale.deliveryDelayPenaltyEur) : 0;
  const salePriceEur = Number(sale.salePriceEur);

  const extraWorksAmount = Number(sale.extraWorksAmountEur);
  const extraWorksCollected = sale.extraWorksCollections.reduce(
    (sum, c) => sum + Number(c.amountEur),
    0
  );
  const extraWorksRemaining = extraWorksAmount - extraWorksCollected;

  // Commission visibility is keyed on the sales channel, NOT agentId presence —
  // a direct sale (FIRMA_DIREKT / FIRMA_TEMSILCISI_DIREKT) must NEVER show
  // commission even if a stray/legacy agentId is set.
  const isAgentSale = sale.salesChannel === "ACENTE_ILE";

  const commissionAmount = Number(sale.commissionAmountEur);
  const commissionPaid = sale.commissionPayments.reduce(
    (sum, c) => sum + Number(c.amountEur),
    0
  );
  const commissionRemaining = commissionAmount - commissionPaid;

  const listPriceEur = Number(sale.listPriceEur);

  // Sözleşme (Contract) context — only when this sale belongs to a real contract
  // (null for every sale until F2 starts creating contracts, so the strip below
  // simply doesn't render for single-sale contracts, the common case).
  const contract = sale.contractId
    ? await prisma.contract.findFirst({
        where: { id: sale.contractId, companyId: user.companyId },
        select: {
          contractNumber: true,
          sales: {
            orderBy: { contractDate: "asc" },
            select: {
              id: true,
              status: true,
              apartment: { select: { unitNo: true } },
              project: { select: { name: true } },
            },
          },
          customers: {
            orderBy: { sortOrder: "asc" },
            select: { customer: { select: { id: true, name: true } } },
          },
        },
      })
    : null;
  const siblingSales = contract?.sales.filter((s) => s.id !== sale.id) ?? [];
  const contractBuyers = contract?.customers.map((c) => c.customer) ?? [];

  return (
    <div className="relative space-y-4">
      <div className="relative z-10 text-sm text-muted-foreground">
        <Link href="/satislar" className="hover:underline">
          Satış Sözleşmeleri
        </Link>
        {" / "}
        <span className="text-foreground">
          {sale.project.name} · {sale.apartment.unitNo}
        </span>
      </div>

      <FadeIn className="relative z-10 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="icon-chip">
            <Building2 className="h-4.5 w-4.5 text-muted-foreground" />
          </div>
          <div>
            {/* Mobile: stack Proje / Daire No / Müşteri vertically; desktop: one
                middot-joined line (sm+). */}
            <h1 className="flex flex-col font-heading text-xl leading-tight font-semibold tracking-[-0.017em] text-foreground sm:block sm:text-2xl">
              <span>{sale.project.name}</span>
              <span className="text-muted-foreground sm:hidden">
                Daire {sale.apartment.unitNo}
              </span>
              <span className="sm:hidden">{sale.customer.name}</span>
              <span className="hidden sm:inline">
                {" "}
                · Daire {sale.apartment.unitNo} · {sale.customer.name}
              </span>
            </h1>
            <Badge
              variant={sale.status === "AKTIF" ? "success" : "danger"}
              className="mt-1.5"
            >
              {sale.status === "AKTIF" ? "Aktif" : "İptal Edildi"}
            </Badge>
          </div>
        </div>
        {/* Mobile: full-width buttons stacked one per row; desktop: horizontal row.
            Targets both the wrapper <a>/<Link> and the inner <button> so a
            Link-wrapped button also fills the row. Dialog buttons are portaled
            outside this container, so they're unaffected. */}
        <div className="flex flex-col gap-2 [&_a]:w-full [&_button]:w-full sm:flex-row sm:flex-wrap sm:items-center sm:[&_a]:w-auto sm:[&_button]:w-auto">
          {/* Visible to every role, including SATIS. SATIS clicking this hits the
              existing PII guard on the Müşteri Kartı, which redirects to
              /musteri-fisi — no role special-casing here on purpose. */}
          <Link href={`/tanimlar/musteriler/${sale.customerId}`}>
            <Button variant="outline">
              <User className="h-4 w-4" />
              Müşteri Kartına Git
            </Button>
          </Link>
          {canEdit && (
            <GenerateContractButton
              saleId={sale.id}
              hasTemplate={hasActiveTemplate}
              missingFields={missingContractFields}
              priorCount={contractHistory.length}
              latestGeneratedAt={
                latestGeneratedAt ? latestGeneratedAt.toISOString() : null
              }
            />
          )}
          <a href={`/api/satislar/${sale.id}/musteri-fisi`}>
            <Button variant="outline">
              <Download className="h-4 w-4" />
              Müşteri Fişi PDF İndir
            </Button>
          </a>
          {canEdit && sale.status === "AKTIF" && (
            <>
              <Link href={`/satislar/${sale.id}/duzenle`}>
                <Button variant="outline">Düzenle</Button>
              </Link>
              <CancelSaleButton saleId={sale.id} />
            </>
          )}
        </div>
      </FadeIn>

      <div className="relative z-10 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Money
          value={salePriceEur}
          className="text-3xl font-semibold tracking-tight sm:text-4xl"
        />
        {listPriceEur > salePriceEur && (
          <span className="text-base text-muted-foreground line-through">
            <Money value={listPriceEur} /> liste
          </span>
        )}
      </div>

      {contract && (
        <FadeIn className="relative z-10 rounded-lg border border-primary/20 bg-primary/5 p-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
              <FileText className="h-4 w-4 text-muted-foreground" />
              Sözleşme {contract.contractNumber}
            </span>
            <span className="text-sm text-muted-foreground">
              Bu sözleşmede {contract.sales.length} daire, {contractBuyers.length}{" "}
              alıcı var.
            </span>
          </div>
          {siblingSales.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">
                Sözleşmedeki diğer daireler:
              </span>
              {siblingSales.map((s) => (
                <Link
                  key={s.id}
                  href={`/satislar/${s.id}`}
                  className="inline-flex items-center rounded-md border border-border bg-background px-2 py-1 text-xs font-medium hover:bg-muted"
                >
                  {s.project.name} · Daire {s.apartment.unitNo}
                  {s.status === "IPTAL" && (
                    <span className="ml-1 text-muted-foreground">(İptal)</span>
                  )}
                </Link>
              ))}
            </div>
          )}
          {contractBuyers.length > 1 && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Alıcılar:</span>
              {contractBuyers.map((b) => (
                <Link
                  key={b.id}
                  href={`/tanimlar/musteriler/${b.id}`}
                  className="inline-flex items-center rounded-md border border-border bg-background px-2 py-1 text-xs font-medium hover:bg-muted"
                >
                  {b.name}
                </Link>
              ))}
            </div>
          )}
        </FadeIn>
      )}

      <section className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Temel Bilgiler
        </h2>
        <dl className="grid grid-cols-1 gap-x-10 text-sm sm:grid-cols-2">
          <Field label="Daire No" value={sale.apartment.unitNo} />
          <Field label="Kat" value={String(sale.apartment.floor)} />
          <Field label="M²" value={sale.apartment.areaM2.toString()} />
          <Field label="Tip" value={sale.apartment.type} />
          <Field label="Cephe" value={sale.apartment.orientation ?? "—"} />
          <Field
            label="Müşteri"
            value={sale.customer.name}
            href={`/tanimlar/musteriler/${sale.customerId}`}
          />
          <Field
            label="Acente"
            value={sale.agent?.name ?? "Direkt Satış"}
            href={sale.agent ? `/tanimlar/emlakcilar/${sale.agentId}` : undefined}
          />
          <Field label="Acente Temsilcisi" value={sale.agencyRepName ?? "—"} />
          <Field
            label="Satış Kanalı"
            value={sale.salesChannel ? SALES_CHANNEL_LABELS[sale.salesChannel] ?? sale.salesChannel : "—"}
          />
          <Field
            label="Satış Temsilcisi"
            value={sale.salesManager?.name ?? "—"}
          />
          <Field
            label="Satış Sorumlusu"
            value={sale.salesRep?.name ?? "—"}
          />
          <Field
            label="Firma Yetkilisi"
            value={sale.companyAuthority?.name ?? "—"}
          />
          <Field
            label="Sözleşme Tarihi"
            value={sale.contractDate.toLocaleDateString("tr-TR")}
          />
          <Field
            label="Proje Teslim Tarihi"
            value={
              sale.project.plannedCompletionDate
                ? sale.project.plannedCompletionDate.toLocaleDateString("tr-TR")
                : "—"
            }
          />
          <Field
            label="Teslim Gecikmesi Ceza Tutarı"
            value={deliveryDelayPenalty > 0 ? <Money value={deliveryDelayPenalty} /> : "—"}
          />
          <Field
            label="Masrafları Kim Öder"
            value={
              sale.masrafKimOder
                ? EXPENSE_PAYER_LABELS[sale.masrafKimOder] ?? sale.masrafKimOder
                : "—"
            }
          />
        </dl>
      </section>

      <SaleFinancials
        saleId={sale.id}
        canEdit={canEdit}
        saleActive={sale.status === "AKTIF"}
        isAgentSale={isAgentSale}
        listPriceEur={Number(sale.listPriceEur)}
        companyDiscountEur={Number(sale.companyDiscountEur)}
        agentCommissionDiscountEur={Number(sale.agentCommissionDiscountEur)}
        salePriceEur={salePriceEur}
        basePriceEur={Number(sale.basePriceEur)}
        commissionRate={Number(sale.commissionRate)}
        commissionAmountEur={Number(sale.commissionAmountEur)}
        installments={sale.installments.map((i) => ({
          id: i.id,
          installmentNo: i.installmentNo,
          dueDate: i.dueDate,
          amountEur: Number(i.amountEur),
        }))}
        initialCollections={sale.collections.map((c) => ({
          id: c.id,
          saleId: c.saleId,
          collectionDate: c.collectionDate,
          amountEur: Number(c.amountEur),
          originalAmount: Number(c.originalAmount),
          originalCurrency: c.originalCurrency,
          exchangeRateType: c.exchangeRateType,
          exchangeRate: c.exchangeRate === null ? null : Number(c.exchangeRate),
          paymentMethod: c.paymentMethod,
          notes: c.notes,
        }))}
      />

      {extraWorksAmount > 0 && (
        <section className="card-surface p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Ek İşler</h2>
            {canEdit && sale.status === "AKTIF" && (
              <ExtraWorksDialog saleId={sale.id} />
            )}
          </div>
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
            <Field label="Ek İşler Tutarı" value={<Money value={extraWorksAmount} />} />
            <Field label="Tahsil Edilen" value={<Money value={extraWorksCollected} />} />
            <Field label="Kalan" value={<Money value={extraWorksRemaining} />} />
          </dl>
        </section>
      )}

      {isAgentSale && (
        <section className="card-surface p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Komisyon</h2>
            {canEdit && sale.status === "AKTIF" && (
              <CommissionPaymentDialog saleId={sale.id} />
            )}
          </div>
          <dl className="mb-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
            <Field label="Toplam Komisyon" value={<Money value={commissionAmount} />} />
            <Field label="Ödenen" value={<Money value={commissionPaid} />} />
            <Field label="Kalan" value={<Money value={commissionRemaining} />} />
          </dl>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tarih</TableHead>
                <TableHead>Tutar</TableHead>
                <TableHead>Ödeme Yöntemi</TableHead>
                <TableHead>Not</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sale.commissionPayments.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4}>
                    <EmptyState
                      icon={Landmark}
                      title="Henüz komisyon ödemesi yok"
                      description="Bu satış için kaydedilmiş bir komisyon ödemesi bulunmuyor."
                    />
                  </TableCell>
                </TableRow>
              )}
              {sale.commissionPayments.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{p.paymentDate.toLocaleDateString("tr-TR")}</TableCell>
                  <TableCell><Money value={p.amountEur.toString()} /></TableCell>
                  <TableCell>{PAYMENT_METHOD_LABELS[p.paymentMethod]}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {p.notes ?? "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}

      <SaleApartmentFeatures
        saleId={sale.id}
        initialFeatures={saleApartmentFeatures}
        options={apartmentFeatureOptions.map((o) => o.name)}
        canEdit={canEdit && sale.status === "AKTIF"}
      />

      <section className="card-surface p-4">
        <h2 className="mb-1 text-sm font-semibold text-foreground">
          Site Özellikleri
        </h2>
        <p className="mb-3 text-xs text-muted-foreground">
          Projeden gelir (salt okunur) — Proje Kartından düzenlenir.
        </p>
        {projectSiteFeatures.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {projectSiteFeatures.map((f) => (
              <Badge key={f} variant="outline">
                {f}
              </Badge>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Bu proje için site özelliği tanımlanmamış.
          </p>
        )}
      </section>

      <SaleExpenseItems
        saleId={sale.id}
        items={sale.expenseItems.map((e) => ({
          id: e.id,
          expenseItem: e.expenseItem,
          payer: e.payer,
          amountEur: Number(e.amountEur),
        }))}
        expenseOptions={expenseOptions.map((o) => o.name)}
        canEdit={canEdit && sale.status === "AKTIF"}
      />

      <section className="card-surface p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
          <FileText className="h-4 w-4" />
          Sözleşme Geçmişi
        </h2>
        {contractHistory.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="Henüz sözleşme oluşturulmadı"
            description={
              canEdit
                ? "Yukarıdaki \"Sözleşme Oluştur\" ile bu satış için bir Word sözleşmesi oluşturabilirsiniz."
                : "Bu satış için henüz bir sözleşme oluşturulmamış."
            }
          />
        ) : (
          <ul className="space-y-2">
            {contractHistory.map((c) => (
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

      <section className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-foreground">Notlar</h2>
        <p className="text-sm text-muted-foreground">
          {sale.notes || "Not eklenmemiş."}
        </p>
      </section>
    </div>
  );
}
