import { notFound } from "next/navigation";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { parseSiteFeatures } from "../site-features";
import { parseStoreFeatures } from "../store-features";
import { ProjeKartiClient } from "./proje-karti-client";

export const dynamic = "force-dynamic";

export default async function ProjeKartiPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUserPage();
  // GEÇİCİ (2026-09-11): SATIS erişim kısıtı kaldırıldı — FINANS/YONETICI ile eşit
  // erişim (kullanıcı kararı). KALICI hâlde SATIS /musteri-fisi'ye. bkz. CLAUDE.md.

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

  // Site-özellikleri checkbox list is now sourced from the company's active
  // SiteFeatureOption catalog. withCurrent tolerance: any value already SAVED on
  // this project that is no longer active (deactivated) is appended so it stays
  // visible + checked and isn't silently dropped from the picker.
  const storedSiteFeatures = parseSiteFeatures(project.siteFeatures);
  const activeSiteFeatures = await prisma.siteFeatureOption.findMany({
    where: { companyId: user.companyId, isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { name: true },
  });
  const activeNames = activeSiteFeatures.map((o) => o.name);
  const siteFeatureOptions = [
    ...activeNames,
    ...storedSiteFeatures.filter((s) => !activeNames.includes(s)),
  ];

  // Dükkan-özellikleri checkbox list — identical withCurrent pattern to site
  // features above (active StoreFeatureOption names + any deactivated-but-saved
  // value appended so it stays visible + checked).
  const storedStoreFeatures = parseStoreFeatures(project.storeFeatures);
  const activeStoreFeatures = await prisma.storeFeatureOption.findMany({
    where: { companyId: user.companyId, isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { name: true },
  });
  const activeStoreNames = activeStoreFeatures.map((o) => o.name);
  const storeFeatureOptions = [
    ...activeStoreNames,
    ...storedStoreFeatures.filter((s) => !activeStoreNames.includes(s)),
  ];

  return (
    <ProjeKartiClient
      canEdit={user.role !== "YONETICI"}
      totalApartments={project._count.apartments}
      typeBreakdown={typeBreakdown}
      siteFeatureOptions={siteFeatureOptions}
      storeFeatureOptions={storeFeatureOptions}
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
        storeFeatures: parseStoreFeatures(project.storeFeatures),
      }}
    />
  );
}
