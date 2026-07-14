import { requireUser } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { fetchFilteredSales } from "@/lib/sale-filters";
import { SatislarClient } from "./satislar-client";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

export default async function SatislarPage({
  searchParams,
}: {
  searchParams: {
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
  };
}) {
  const user = await requireUser();
  const page = Math.max(1, Number(searchParams.page) || 1);
  const showCancelled = searchParams.showCancelled === "1";

  const [allSales, projects, agents, apartmentTypes] = await Promise.all([
    fetchFilteredSales(user.companyId, searchParams),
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
        customerName: s.customerName,
        unitNo: s.unitNo,
        type: s.type,
        floor: s.floor,
        contractDate: s.contractDate.toISOString(),
        salePriceEur: s.salePriceEur.toString(),
        collectedEur: s.collectedEur,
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
        projectId: searchParams.projectId ?? "",
        agentId: searchParams.agentId ?? "",
        type: searchParams.type ?? "",
        from: searchParams.from ?? "",
        to: searchParams.to ?? "",
        customer: searchParams.customer ?? "",
        unitNo: searchParams.unitNo ?? "",
        showCancelled,
        percentRange: searchParams.percentRange ?? "",
      }}
    />
  );
}
