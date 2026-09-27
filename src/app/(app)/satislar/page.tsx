import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { fetchFilteredSales, type FilteredSaleRow } from "@/lib/sale-filters";
import { SatislarClient, type SaleLine, type SaleGroup } from "./satislar-client";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

// Serialize a filtered sale into the client-facing line shape (Dates/Decimals
// become strings so the Server → Client prop is plain-serializable).
function toLine(s: FilteredSaleRow): SaleLine {
  return {
    id: s.id,
    projectName: s.projectName,
    buyers: s.buyers,
    customerName: s.customerName,
    apartmentId: s.apartmentId,
    unitNo: s.unitNo,
    type: s.type,
    floor: s.floor,
    m2: s.areaM2.toString(),
    contractDate: s.contractDate.toISOString(),
    salePriceEur: s.salePriceEur.toString(),
    collectedEur: s.collectedEur,
    currentSalesRepNames: s.currentSalesRepNames,
    agentName: s.agentName,
    status: s.status,
  };
}

export default async function SatislarPage({
  searchParams,
}: {
  searchParams: Promise<{
    projectId?: string;
    agentId?: string;
    type?: string;
    from?: string;
    to?: string;
    customer?: string;
    unitNo?: string;
    page?: string;
    showCancelled?: string;
    percentRange?: string;
    sozlesmeNo?: string;
    salesRep?: string;
    minTutar?: string;
    maxTutar?: string;
  }>;
}) {
  const user = await requireUserPage();
  const resolvedSearchParams = await searchParams;
  const page = Math.max(1, Number(resolvedSearchParams.page) || 1);
  const showCancelled = resolvedSearchParams.showCancelled === "1";

  const [allSales, projects, agents, apartmentTypes, salesRepUsers] = await Promise.all([
    fetchFilteredSales(user.companyId, resolvedSearchParams),
    prisma.project.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.agent.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.apartment.findMany({
      where: { project: { companyId: user.companyId } },
      select: { type: true },
      distinct: ["type"],
      orderBy: { type: "asc" },
    }),
    // "Güncel Satış Temsilcisi" filter — every active company user (no role
    // restriction) PLUS any deactivated user still assigned as a current rep, so
    // their contracts stay filterable (shown with "(pasif)").
    prisma.user.findMany({
      where: {
        companyId: user.companyId,
        OR: [{ isActive: true }, { currentSalesRepFor: { some: {} } }],
      },
      select: { id: true, name: true, isActive: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const salesReps = salesRepUsers.map((u) => ({
    id: u.id,
    name: u.isActive ? u.name : `${u.name} (pasif)`,
  }));

  // Fetch the contract meta (number + authoritative contract date) for every
  // distinct contractId present in the filtered sales. Company-scoped as always.
  const contractIds = [
    ...new Set(allSales.map((s) => s.contractId).filter((id): id is string => !!id)),
  ];
  const contracts = contractIds.length
    ? await prisma.contract.findMany({
        where: { id: { in: contractIds }, companyId: user.companyId },
        select: { id: true, contractNumber: true, contractDate: true, cancelledAt: true },
      })
    : [];
  const contractMap = new Map(contracts.map((c) => [c.id, c]));

  // Group the (contractDate-desc ordered) sales into display groups:
  //  • null contractId → its own single-line group (plain row).
  //  • real contractId → one grouped contract with N daire lines, placed at the
  //    position of its first-seen sale so ordering stays stable.
  const groups: SaleGroup[] = [];
  const groupIndexByContract = new Map<string, number>();
  for (const s of allSales) {
    if (!s.contractId) {
      groups.push({ kind: "single", line: toLine(s) });
      continue;
    }
    const existing = groupIndexByContract.get(s.contractId);
    if (existing === undefined) {
      const c = contractMap.get(s.contractId);
      groupIndexByContract.set(s.contractId, groups.length);
      groups.push({
        kind: "contract",
        contractId: s.contractId,
        contractNumber: c?.contractNumber ?? "—",
        contractDate: (c?.contractDate ?? s.contractDate).toISOString(),
        cancelled: c?.cancelledAt != null,
        lines: [toLine(s)],
      });
    } else {
      (groups[existing] as Extract<SaleGroup, { kind: "contract" }>).lines.push(
        toLine(s)
      );
    }
  }

  const total = groups.length;
  const pageGroups = groups.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <SatislarClient
      groups={pageGroups}
      total={total}
      page={page}
      pageSize={PAGE_SIZE}
      projects={projects}
      agents={agents}
      types={apartmentTypes.map((t) => t.type)}
      salesReps={salesReps}
      canCreate={user.role !== "YONETICI"}
      filters={{
        projectId: resolvedSearchParams.projectId ?? "",
        agentId: resolvedSearchParams.agentId ?? "",
        type: resolvedSearchParams.type ?? "",
        from: resolvedSearchParams.from ?? "",
        to: resolvedSearchParams.to ?? "",
        customer: resolvedSearchParams.customer ?? "",
        unitNo: resolvedSearchParams.unitNo ?? "",
        showCancelled,
        percentRange: resolvedSearchParams.percentRange ?? "",
        sozlesmeNo: resolvedSearchParams.sozlesmeNo ?? "",
        salesRep: resolvedSearchParams.salesRep ?? "",
        minTutar: resolvedSearchParams.minTutar ?? "",
        maxTutar: resolvedSearchParams.maxTutar ?? "",
      }}
    />
  );
}
