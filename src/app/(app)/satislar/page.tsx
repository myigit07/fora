import { requireUser } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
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
  };
}) {
  const user = await requireUser();
  const page = Math.max(1, Number(searchParams.page) || 1);

  const showCancelled = searchParams.showCancelled === "1";

  const where = {
    companyId: user.companyId,
    ...(showCancelled ? {} : { status: "AKTIF" as const }),
    ...(searchParams.projectId ? { projectId: searchParams.projectId } : {}),
    ...(searchParams.agentId ? { agentId: searchParams.agentId } : {}),
    ...(searchParams.type || searchParams.unitNo
      ? {
          apartment: {
            ...(searchParams.type ? { type: searchParams.type } : {}),
            ...(searchParams.unitNo
              ? { unitNo: { contains: searchParams.unitNo } }
              : {}),
          },
        }
      : {}),
    ...(searchParams.customer
      ? { customer: { name: { contains: searchParams.customer } } }
      : {}),
    ...(searchParams.from || searchParams.to
      ? {
          contractDate: {
            ...(searchParams.from ? { gte: new Date(searchParams.from) } : {}),
            ...(searchParams.to ? { lte: new Date(searchParams.to) } : {}),
          },
        }
      : {}),
  };

  const [sales, total, projects, agents, apartmentTypes] = await Promise.all([
    prisma.sale.findMany({
      where,
      select: {
        id: true,
        contractDate: true,
        salePriceEur: true,
        status: true,
        project: { select: { name: true } },
        apartment: { select: { unitNo: true, type: true, floor: true } },
        customer: { select: { name: true } },
        collections: { select: { amountEur: true } },
      },
      orderBy: { contractDate: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.sale.count({ where }),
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

  return (
    <SatislarClient
      sales={sales.map((s) => ({
        id: s.id,
        projectName: s.project.name,
        customerName: s.customer.name,
        unitNo: s.apartment.unitNo,
        type: s.apartment.type,
        floor: s.apartment.floor,
        contractDate: s.contractDate.toISOString(),
        salePriceEur: s.salePriceEur.toString(),
        collectedEur: s.collections.reduce(
          (sum, c) => sum + Number(c.amountEur),
          0
        ),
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
      }}
    />
  );
}
