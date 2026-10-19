import { notFound } from "next/navigation";
import Link from "next/link";
import type { ReactNode } from "react";
import { Building2, User } from "lucide-react";
import { requirePermissionPage } from "@/lib/guards";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { Money } from "@/components/ui/money";
import { EUR } from "@/lib/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FadeIn } from "@/components/ui/fade-in";
import { SALES_CHANNEL_LABELS, EXPENSE_PAYER_LABELS } from "@/lib/labels";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import {
  CURRENT_SALES_REPS_SELECT,
  INITIAL_SALES_REPS_SELECT,
  formatSalesRepNames,
  toSalesRepPeople,
} from "@/lib/contract/sales-reps";
import { parseSiteFeatures } from "../../tanimlar/projeler/site-features";
import { parseApartmentFeatures } from "../apartment-features";
import { SaleExpenseItems } from "./sale-expense-items";
import { SaleApartmentFeatures } from "./sale-apartment-features";
import { SaleFinancials } from "./sale-financials";
import { ExtraWorksDialog } from "./extra-works-dialog";
import { TotalField } from "./total-field";

function Field({
  label,
  value,
  strong,
  href,
}: {
  label: ReactNode;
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

/**
 * The PER-APARTMENT (one Sale) detail body — everything that used to live on the
 * Satış Kartı page EXCEPT contract-level concerns (Sözleşme Oluştur / Müşteri Fişi
 * / Sözleşmeyi Düzenle / the contract context strip / Sözleşme Geçmişi), which now
 * live on the parent Sözleşme Kartı. Since the standalone /satislar/[id] route was
 * removed (Faz 5b), this is rendered ONLY by /sozlesmeler/[id] — inline for a
 * single-apartment contract, and inside each apartment accordion for a
 * multi-apartment one. Loads its own data so callers stay thin.
 *
 * Taksit Planı / Tahsilatlar / Komisyon tabloları BURADA DEĞİL — Sözleşme
 * Kartı sayfasında, daire başlıkları altında (sozlesmeler/[id]/payment-tables/).
 * Kayan bölümde kalanlar: başlık, Temel Bilgiler (Satış Kanalı/Acente dahil),
 * çok dairelide daire Fiyat Özeti, Ek İşler, Daire Özellikleri, Site
 * Özellikleri, Masraf Kalemleri, Notlar.
 */
export async function SaleCard({
  saleId,
  // Tek-daireli Sözleşme Kartı'nda düz "Fiyat Özeti" bloğu gizlenir; onun yerine
  // sözleşme seviyesinde D2 PriceSummaryD2 gösterilir (çift oluşumu önler). Çok
  // daireli sözleşmelerde her daire kartı kendi detaylı Fiyat Özeti'ni korur.
  showPriceSummary = true,
}: {
  saleId: string;
  showPriceSummary?: boolean;
}) {
  const user = await requirePermissionPage("contract.view");
  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    include: {
      project: true,
      apartment: true,
      // v2: buyer name(s) + link target from the contract's uniform buyer list.
      // paymentEntryMode: ORTAK'ta daire Tahsilat Durumu çubuğu gizlenir.
      contract: {
        select: {
          paymentEntryMode: true,
          // Çoklu para birimi: tüm tutarlar sözleşme biriminde.
          currency: true,
          // Satış temsilcileri Sözleşme seviyesinde (İlk + Güncel, çoklu).
          initialSalesReps: INITIAL_SALES_REPS_SELECT,
          currentSalesReps: CURRENT_SALES_REPS_SELECT,
          customers: {
            orderBy: { sortOrder: "asc" },
            select: { customerId: true, customer: { select: { name: true } } },
          },
        },
      },
      // Only the shown name — never load full User/Agent rows (passwordHash etc.).
      agent: { select: { name: true } },
      companyAuthority: { select: { name: true } },
      // Yalnız toplam (daire Fiyat Özeti'ndeki Tahsilat Durumu çubuğu).
      collections: { select: { contractAmount: true } },
      extraWorksCollections: { orderBy: { collectionDate: "desc" } },
      expenseItems: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
    },
  });
  if (!sale || sale.companyId !== user.companyId) {
    notFound();
  }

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

  // Yazma düğmeleri yetki haritasından; iptal edilmiş daire (sale.status ≠ AKTIF) salt-okunur.
  const active = sale.status === "AKTIF";
  const canEditSale = can(user.role, "sale.edit") && active;
  const canPay = can(user.role, "payment.write") && active;
  const canFeatures = can(user.role, "contract.buyersFeatures.edit") && active;
  const canExpense = can(user.role, "expense.write") && active;
  // v2: the apartment's buyer(s) = its contract's uniform buyer list. The single
  // "Müşteri" link targets the first buyer.
  const buyerDisplayName = saleBuyerDisplayName(sale);
  const buyerLinkId = sale.contract?.customers[0]?.customerId ?? null;
  const projectSiteFeatures = parseSiteFeatures(sale.project.siteFeatures);
  const saleApartmentFeatures = parseApartmentFeatures(sale.apartmentFeatures);
  const deliveryDelayPenalty =
    sale.deliveryDelayPenalty !== null ? Number(sale.deliveryDelayPenalty) : 0;
  const currency = sale.contract?.currency ?? EUR;
  const salePriceEur = Number(sale.salePrice);
  const listPriceGrossEur = Number(sale.listPriceGross);

  const extraWorksAmount = Number(sale.extraWorksAmount);
  const extraWorksCollected = sale.extraWorksCollections.reduce(
    (sum, c) => sum + Number(c.contractAmount),
    0
  );
  const extraWorksRemaining = extraWorksAmount - extraWorksCollected;

  // ORTAK'ta daire tahsilatı yoktur (tahsilat sözleşme seviyesinde) → daire Fiyat
  // Özeti'ndeki Tahsilat Durumu çubuğu gizlenir.
  const isOrtakContract = sale.contract?.paymentEntryMode === "ORTAK";
  const isAgentSale = sale.salesChannel === "ACENTE_ILE";
  const totalCollected = sale.collections.reduce((sum, c) => sum + Number(c.contractAmount), 0);

  return (
    <div className="space-y-4">
      <FadeIn className="relative z-10 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="icon-chip">
            <Building2 className="h-4.5 w-4.5 text-muted-foreground" />
          </div>
          <div>
            <h2 className="flex flex-col font-heading text-lg leading-tight font-semibold tracking-[-0.017em] text-foreground sm:block sm:text-xl">
              <span>{sale.project.name}</span>
              <span className="text-muted-foreground sm:hidden">
                Daire {sale.apartment.unitNo}
              </span>
              <span className="sm:hidden">{buyerDisplayName}</span>
              <span className="hidden sm:inline">
                {" "}
                · Daire {sale.apartment.unitNo} · {buyerDisplayName}
              </span>
            </h2>
            <Badge
              variant={sale.status === "AKTIF" ? "success" : "danger"}
              className="mt-1.5"
            >
              {sale.status === "AKTIF" ? "Aktif" : "İptal Edildi"}
            </Badge>
          </div>
        </div>
        <div className="flex flex-col gap-2 [&_a]:w-full [&_button]:w-full sm:flex-row sm:flex-wrap sm:items-center sm:[&_a]:w-auto sm:[&_button]:w-auto">
          <Link href={`/tanimlar/musteriler/${buyerLinkId}`}>
            <Button variant="outline">
              <User className="h-4 w-4" />
              Müşteri Kartına Git
            </Button>
          </Link>
          {canEditSale && (
            <Link href={`/satislar/${sale.id}/duzenle`}>
              <Button variant="outline">Düzenle</Button>
            </Link>
          )}
        </div>
      </FadeIn>

      <div className="relative z-10 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Money
          value={salePriceEur}
          currency={currency}
          className="text-2xl font-semibold tracking-tight sm:text-3xl"
        />
        {listPriceGrossEur > salePriceEur && (
          <span className="text-base text-muted-foreground line-through">
            <Money value={listPriceGrossEur} currency={currency} /> liste (brüt)
          </span>
        )}
      </div>

      <section className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-foreground">Temel Bilgiler</h2>
        <dl className="grid grid-cols-1 gap-x-10 text-sm sm:grid-cols-2">
          <Field label="Daire No" value={sale.apartment.unitNo} />
          <Field label="Kat" value={String(sale.apartment.floor)} />
          <Field label="M²" value={sale.apartment.areaM2.toString()} />
          <Field label="Tip" value={sale.apartment.type} />
          <Field label="Cephe" value={sale.apartment.orientation ?? "—"} />
          <Field
            label="Müşteri"
            value={buyerDisplayName}
            href={`/tanimlar/musteriler/${buyerLinkId}`}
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
            label={
              <>
                İlk Satış Temsilcisi{" "}
                <span className="text-xs">(Sözleşmeyi yapan temsilci)</span>
              </>
            }
            value={formatSalesRepNames(toSalesRepPeople(sale.contract?.initialSalesReps)) ?? "—"}
          />
          <Field
            label="Güncel Satış Temsilcisi"
            value={formatSalesRepNames(toSalesRepPeople(sale.contract?.currentSalesReps)) ?? "—"}
          />
          <Field label="Firma Yetkilisi" value={sale.companyAuthority?.name ?? "—"} />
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
            value={deliveryDelayPenalty > 0 ? <Money value={deliveryDelayPenalty} currency={currency} /> : "—"}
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

      {showPriceSummary && (
        <SaleFinancials
          isAgentSale={isAgentSale}
          showCollectionProgress={!isOrtakContract}
          listPriceGrossEur={listPriceGrossEur}
          listPriceGrossManual={sale.listPriceGrossManual}
          listPriceNetEur={Number(sale.listPriceNet)}
          listPriceNetManual={sale.listPriceNetManual}
          salePriceEur={salePriceEur}
          commissionAmountEur={Number(sale.commissionAmount)}
          totalCollected={totalCollected}
          currency={currency}
        />
      )}

      {extraWorksAmount > 0 && (
        <section className="card-surface p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Ek İşler</h2>
            {canPay && <ExtraWorksDialog saleId={sale.id} />}
          </div>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
            <TotalField label="Ek İşler Tutarı" value={<Money value={extraWorksAmount} currency={currency} />} />
            <TotalField label="Tahsil Edilen" value={<Money value={extraWorksCollected} currency={currency} />} />
            <TotalField label="Kalan" value={<Money value={extraWorksRemaining} currency={currency} />} />
          </dl>
        </section>
      )}

      <SaleApartmentFeatures
        saleId={sale.id}
        initialFeatures={saleApartmentFeatures}
        options={apartmentFeatureOptions.map((o) => o.name)}
        canEdit={canFeatures}
      />

      <section className="card-surface p-4">
        <h2 className="mb-1 text-sm font-semibold text-foreground">Site Özellikleri</h2>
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
          amountEur: Number(e.amount),
        }))}
        currency={currency}
        expenseOptions={expenseOptions.map((o) => o.name)}
        canEdit={canExpense}
      />

      <section className="card-surface p-4">
        {/* Satış notu: sihirbazın Notlar adımında girilir; yalnız Satış Kartı Düzenle
            (sale.edit) ile değişir — burada salt-okunur. Sözleşme notları ayrı (Sözleşme Notu). */}
        <h2 className="mb-3 text-sm font-semibold text-foreground">Satış Notu</h2>
        <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
          {sale.notes || "Satış notu eklenmemiş."}
        </p>
      </section>
    </div>
  );
}
