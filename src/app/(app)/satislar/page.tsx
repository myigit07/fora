import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { fetchFilteredSales } from "@/lib/sale-filters";
import { SatislarClient } from "./satislar-client";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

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
  }>;
}) {
  const user = await requireUserPage();
  const resolvedSearchParams = await searchParams;
  const page = Math.max(1, Number(resolvedSearchParams.page) || 1);
  const showCancelled = resolvedSearchParams.showCancelled === "1";

  const [allSales, projects, agents, apartmentTypes] = await Promise.all([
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
  ]);

  const total = allSales.length;
  const pageSales = allSales.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <SatislarClient
      sales={pageSales.map((s) => ({
        id: s.id,
        projectName: s.projectName,
        customerId: s.customerId,
        customerName: s.customerName,
        apartmentId: s.apartmentId,
        unitNo: s.unitNo,
        type: s.type,
        floor: s.floor,
        contractDate: s.contractDate.toISOString(),
        salePriceEur: s.salePriceEur.toString(),
        collectedEur: s.collectedEur,
        salesManagerName: s.salesManagerName,
        agentName: s.agentName,
        status: s.status,
      }))}
      total={total}
      page={page}
      pageSize={PAGE_SIZE}
      projects={projects}
      agents={agents}
      types={apartmentTypes.map((t) => t.type)}
      canCreate={user.role === "FINANS"}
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
      }}
    />
  );
}
