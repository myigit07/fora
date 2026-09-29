import { requireNonSatisPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import { buildOrtakLedgers } from "@/lib/contract/ortak-report-ledgers";
import type { SaleForReports } from "./aggregations";
import {
  CURRENT_SALES_REPS_SELECT,
  formatSalesRepNames,
  toSalesRepPeople,
} from "@/lib/contract/sales-reps";

/**
 * Shared loader for the per-report routes (satis / tahsilat-alacak /
 * acente-komisyon / gerceklesen-tahsilat / satis-ekibi). Each report page is
 * its own route now, so the (previously page-local) query lives here to avoid
 * duplicating it five times. Scopes to the current user's company + AKTIF sales.
 *
 * ORTAK-mode contracts keep their installments/collections at the Contract level
 * (saleId NULL), so the per-Sale relations below are empty for them. We fetch the
 * contract-level rows separately and distribute them across the contract's sales
 * by price ratio (see `distributeOrtakContract`) so every downstream aggregation
 * (collected, remaining, overdue, expected, realized) reflects ORTAK contracts too.
 */
export async function getReportSales(): Promise<SaleForReports[]> {
  // Data-layer guard: SATIS bounced to /musteri-fisi before any report data
  // is loaded (authoritative block; middleware is edge defense-in-depth only).
  const user = await requireNonSatisPage();

  const sales = await prisma.sale.findMany({
    where: { companyId: user.companyId, status: "AKTIF" },
    select: {
      id: true,
      contractDate: true,
      status: true,
      salesChannel: true,
      listPriceGross: true,
      listPriceNet: true,
      salePrice: true,
      commissionAmount: true,
      contractId: true,
      contract: {
        select: {
          contractNumber: true,
          paymentEntryMode: true,
          // Güncel Satış Temsilcisi(leri) — the Satış Ekibi report's person dimension.
          currentSalesReps: CURRENT_SALES_REPS_SELECT,
          // v2: buyer name(s) come from the contract's uniform buyer list.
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
        select: {
          id: true,
          collectionDate: true,
          amountEur: true,
          contractAmount: true,
          paymentMethod: true,
        },
        orderBy: { collectionDate: "desc" },
      },
      commissionPayments: { select: { contractAmount: true } },
    },
    orderBy: { contractDate: "asc" },
  });

  const ortakLedgers = await buildOrtakLedgers(user.companyId, sales);

  return sales.map((s) => {
    const ledger =
      s.contract?.paymentEntryMode === "ORTAK" ? ortakLedgers.get(s.id) : undefined;
    const installments = ledger
      ? ledger.installments
      : s.installments.map((i) => ({
          id: i.id,
          dueDate: i.dueDate,
          amountEur: Number(i.amount),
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
      : // Borçtan düşen tutar (sözleşme para birimi) — FIFO/kalan taksitlerle aynı birimde.
        s.collections.reduce((sum, c) => sum + Number(c.contractAmount), 0);

    return {
      id: s.id,
      contractDate: s.contractDate,
      status: s.status,
      salesChannel: s.salesChannel,
      listPriceGrossEur: Number(s.listPriceGross),
      listPriceNetEur: Number(s.listPriceNet),
      salePriceEur: Number(s.salePrice),
      projectId: s.project.id,
      projectName: s.project.name,
      apartmentType: s.apartment.type,
      unitNo: s.apartment.unitNo,
      // v2: joined contract buyer names (falls back to the legacy Sale.customer for
      // null-contract sales). Grouping/counting logic is unchanged (Faz 4).
      customerName: saleBuyerDisplayName(s),
      contractId: s.contractId,
      contractNumber: s.contract?.contractNumber ?? null,
      paymentEntryMode: s.contract?.paymentEntryMode ?? null,
      agentId: s.agent?.id ?? null,
      agentName: s.agent?.name ?? null,
      agentFirmName: s.agent?.firmName ?? null,
      currentSalesReps: toSalesRepPeople(s.contract?.currentSalesReps),
      currentSalesRepNames: formatSalesRepNames(toSalesRepPeople(s.contract?.currentSalesReps)),
      commissionAmountEur: Number(s.commissionAmount),
      installments,
      collections,
      totalCollected,
      totalCommissionPaid: s.commissionPayments.reduce(
        (sum, c) => sum + Number(c.contractAmount),
        0
      ),
    };
  });
}
