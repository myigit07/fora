import { Building2, ReceiptText } from "lucide-react";
import { requirePermissionPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import { UserMenu } from "@/components/layout/user-menu";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { MusteriFisiClient } from "./musteri-fisi-client";
import { toEur } from "@/lib/money";

export const dynamic = "force-dynamic";

export default async function MusteriFisiPage() {
  const user = await requirePermissionPage("contract.musteriFisi");

  const [company, sales] = await Promise.all([
    prisma.company.findUnique({
      where: { id: user.companyId },
      select: { name: true },
    }),
    prisma.sale.findMany({
      where: { companyId: user.companyId },
      select: {
        id: true,
        contractId: true,
        salePrice: true,
        status: true,
        project: { select: { name: true } },
        apartment: { select: { unitNo: true } },
        // v2: buyer name(s) from the contract's uniform buyer list.
        contract: {
          select: {
            id: true,
            contractNumber: true,
            contractDate: true,
            currency: true,
            eurRate: true,
            customers: {
              orderBy: { sortOrder: "asc" },
              select: { customer: { select: { name: true } } },
            },
          },
        },
      },
      orderBy: { contractDate: "desc" },
    }),
  ]);

  // The Müşteri Fişi is now a CONTRACT-level document: one row per Sözleşme with a
  // single download. Sales are grouped by contractId (order preserved by the
  // contractDate-desc query); a legacy null-contract sale becomes its own row and
  // falls back to the per-sale route.
  type FisiRow = {
    key: string;
    downloadHref: string;
    contractLabel: string;
    customerNames: string;
    unitNos: string;
    // Sözleşme para biriminde toplam + EUR karşılığı (satır parantezi).
    total: number;
    currency: string;
    totalEur: number;
    status: "AKTIF" | "IPTAL";
  };
  const contractRows = new Map<string, FisiRow>();
  const rows: FisiRow[] = [];
  for (const s of sales) {
    const price = Number(s.salePrice);
    if (s.contractId && s.contract) {
      const existing = contractRows.get(s.contractId);
      if (existing) {
        existing.total += price;
        if (!existing.unitNos.split(", ").includes(s.apartment.unitNo)) {
          existing.unitNos += `, ${s.apartment.unitNo}`;
        }
        // customerNames already holds the full contract buyer list (uniform across
        // daires) — no per-daire accumulation needed.
        if (s.status === "AKTIF") existing.status = "AKTIF";
      } else {
        const row: FisiRow = {
          key: s.contractId,
          downloadHref: `/api/sozlesmeler/${s.contractId}/musteri-fisi`,
          contractLabel: s.contract.contractNumber,
          // v2: all contract buyers (uniform), joined; not just the primary.
          customerNames: saleBuyerDisplayName(s),
          unitNos: s.apartment.unitNo,
          total: price,
          currency: s.contract.currency,
          totalEur: 0,
          status: s.status,
        };
        contractRows.set(s.contractId, row);
        rows.push(row);
      }
    }
    // Legacy null-contract sales (none remain after the F3 reseed) have no
    // contract-level Müşteri Fişi and the per-sale route was removed — skip them.
  }
  // EUR karşılığı: sözleşme toplamı sözleşme kuruyla (EUR'da kur 1 → aynı).
  const rateByContract = new Map(
    sales.flatMap((s) => (s.contract ? [[s.contract.id, Number(s.contract.eurRate)] as const] : []))
  );
  for (const r of rows) r.totalEur = toEur(r.total, rateByContract.get(r.key) ?? 1);

  return (
    <div className="min-h-screen bg-muted/20">
      <header className="flex h-14 items-center justify-between border-b bg-sidebar px-4">
        <div className="flex items-center gap-2.5 text-sidebar-foreground">
          <div className="icon-chip-accent">
            <Building2 className="h-4 w-4 text-muted-foreground" />
          </div>
          <span className="font-heading text-sm font-semibold tracking-tight">
            {company?.name ?? "FORA"}
          </span>
        </div>
        <UserMenu name={user.name} role={user.role} />
      </header>

      <main className="relative mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
        <Spotlight className="opacity-60" />
        <FadeIn className="relative z-10">
          <PageHeader
            icon={ReceiptText}
            title="Müşteri Fişi"
            description="Satış kayıtlarını görüntüleyin ve müşteri fişi PDF indirin."
          />
        </FadeIn>
        <MusteriFisiClient rows={rows} />
      </main>
    </div>
  );
}
