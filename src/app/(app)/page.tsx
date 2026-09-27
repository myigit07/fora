import { requireNonSatisPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import {
  CURRENT_SALES_REPS_SELECT,
  formatSalesRepNames,
  toSalesRepPeople,
} from "@/lib/contract/sales-reps";
import { DashboardClient } from "./dashboard-client";
import { buildOrtakLedgers } from "@/lib/contract/ortak-report-ledgers";
import type { SaleForReports } from "./raporlar/aggregations";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  // Dashboard surfaces revenue/commission via the SAME aggregation code paths as
  // Raporlar (SaleForReports + buildOrtakLedgers + computeDashboardTotals), which
  // SATIS must never see. Middleware already bounces SATIS off "/", but this is the
  // authoritative per-page block (defense-in-depth, mirrors the report guards).
  const user = await requireNonSatisPage();

  const [sales, projects] = await Promise.all([
    prisma.sale.findMany({
      where: { companyId: user.companyId },
      select: {
        id: true,
        contractId: true,
        contractDate: true,
        status: true,
        salesChannel: true,
        listPriceGrossEur: true,
        listPriceNetEur: true,
        salePriceEur: true,
        commissionAmountEur: true,
        project: { select: { id: true, name: true } },
        apartment: { select: { type: true, unitNo: true } },
        // v2: buyer name(s) from the contract's uniform buyer list.
        contract: {
          select: {
            paymentEntryMode: true,
            // Güncel Satış Temsilcisi(leri) — "Satış Temsilcisi" columns.
            currentSalesReps: CURRENT_SALES_REPS_SELECT,
            customers: {
              orderBy: { sortOrder: "asc" },
              select: { customer: { select: { name: true } } },
            },
          },
        },
        agent: { select: { id: true, name: true, firmName: true } },
        installments: { select: { id: true, dueDate: true, amountEur: true } },
        collections: {
          select: {
            id: true,
            collectionDate: true,
            amountEur: true,
            paymentMethod: true,
          },
          orderBy: { collectionDate: "desc" },
        },
        commissionPayments: { select: { amountEur: true } },
      },
    }),
    prisma.project.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  // ORTAK contracts keep their installments/collections at the Contract level;
  // distribute them across each contract's sales by price ratio so the dashboard
  // KPIs (collected/remaining/overdue + realized collections) reflect them too.
  const ortakLedgers = await buildOrtakLedgers(user.companyId, sales);

  const salesForReports: SaleForReports[] = sales.map((s) => {
    const ledger =
      s.contract?.paymentEntryMode === "ORTAK" ? ortakLedgers.get(s.id) : undefined;
    const installments = ledger
      ? ledger.installments
      : s.installments.map((i) => ({
          id: i.id,
          dueDate: i.dueDate,
          amountEur: Number(i.amountEur),
        }));
    const collections = ledger
      ? ledger.collections
      : s.collections.map((c) => ({
          id: c.id,
          date: c.collectionDate,
          amountEur: Number(c.amountEur),
          paymentMethod: c.paymentMethod,
        }));
    const totalCollected = ledger
      ? ledger.totalCollected
      : s.collections.reduce((sum, c) => sum + Number(c.amountEur), 0);

    return {
      id: s.id,
      contractId: s.contractId,
      contractDate: s.contractDate,
      status: s.status,
      salesChannel: s.salesChannel,
      listPriceGrossEur: Number(s.listPriceGrossEur),
      listPriceNetEur: Number(s.listPriceNetEur),
      salePriceEur: Number(s.salePriceEur),
      projectId: s.project.id,
      projectName: s.project.name,
      apartmentType: s.apartment.type,
      unitNo: s.apartment.unitNo,
      customerName: saleBuyerDisplayName(s),
      agentId: s.agent?.id ?? null,
      agentName: s.agent?.name ?? null,
      agentFirmName: s.agent?.firmName ?? null,
      currentSalesRepNames: formatSalesRepNames(toSalesRepPeople(s.contract?.currentSalesReps)),
      commissionAmountEur: Number(s.commissionAmountEur),
      installments,
      collections,
      totalCollected,
      totalCommissionPaid: s.commissionPayments.reduce(
        (sum, c) => sum + Number(c.amountEur),
        0
      ),
    };
  });

  return <DashboardClient sales={salesForReports} projects={projects} />;
}
