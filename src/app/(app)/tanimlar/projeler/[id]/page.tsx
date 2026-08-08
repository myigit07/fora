import { notFound, redirect } from "next/navigation";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { parseSiteFeatures } from "../site-features";
import { ProjeKartiClient } from "./proje-karti-client";

export const dynamic = "force-dynamic";

export default async function ProjeKartiPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUserPage();
  if (user.role === "SATIS") {
    redirect("/musteri-fisi");
  }

  const { id } = await params;
  const project = await prisma.project.findUnique({
    where: { id },
    include: { _count: { select: { apartments: true } } },
  });

  if (!project || project.companyId !== user.companyId) {
    notFound();
  }

  // "Daire tipi kırılımı" — computed by grouping the project's linked Daire
  // records by their Tip. NOT a stored value: it stays accurate as units are
  // added in Step 4. `_count.apartments` is the computed "Toplam daire adedi".
  const grouped = await prisma.apartment.groupBy({
    by: ["type"],
    where: { projectId: id },
    _count: { _all: true },
  });
  const typeBreakdown = grouped
    .map((g) => ({ type: g.type, count: g._count._all }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type, "tr"));

  return (
    <ProjeKartiClient
      canEdit={user.role === "FINANS"}
      totalApartments={project._count.apartments}
      typeBreakdown={typeBreakdown}
      project={{
        id: project.id,
        name: project.name,
        description: project.description,
        province: project.province,
        district: project.district,
        neighborhood: project.neighborhood,
        ada: project.ada,
        parsel: project.parsel,
        address: project.address,
        landAreaM2: project.landAreaM2 !== null ? Number(project.landAreaM2) : null,
        projectType: project.projectType,
        blockCount: project.blockCount,
        plannedCompletionDate: project.plannedCompletionDate
          ? project.plannedCompletionDate.toISOString()
          : null,
        completionPercent: project.completionPercent,
        constructionStatus: project.constructionStatus,
        siteFeatures: parseSiteFeatures(project.siteFeatures),
      }}
    />
  );
}
