import { prisma } from "@/lib/prisma";

// Builds a { featureName -> Russian name } map for a company's
// ApartmentFeatureOption catalog, used to fill the {esya_adi_ru} contract tag.
// Only rows with a non-null nameRu are included; Sale.apartmentFeatures stores
// option NAMES, so the map is keyed by name. Not pure (reads the DB) — kept out
// of fill.ts so that module stays framework-agnostic; the generate actions call
// this and pass the result into build(Bundled)ContractTemplateData.
export async function getFeatureNameRuMap(
  companyId: string
): Promise<Record<string, string>> {
  const rows = await prisma.apartmentFeatureOption.findMany({
    where: { companyId, nameRu: { not: null } },
    select: { name: true, nameRu: true },
  });
  const map: Record<string, string> = {};
  for (const row of rows) {
    if (row.nameRu) map[row.name] = row.nameRu;
  }
  return map;
}

// Same, for the SiteFeatureOption catalog -> fills {ozellik_adi_ru} in the
// {#site_ozellikleri} loop. Keyed by name (Project.siteFeatures stores names).
export async function getSiteFeatureNameRuMap(
  companyId: string
): Promise<Record<string, string>> {
  const rows = await prisma.siteFeatureOption.findMany({
    where: { companyId, nameRu: { not: null } },
    select: { name: true, nameRu: true },
  });
  const map: Record<string, string> = {};
  for (const row of rows) {
    if (row.nameRu) map[row.name] = row.nameRu;
  }
  return map;
}

// Same, for the StoreFeatureOption catalog -> fills {ozellik_adi_ru} in the
// {#dukkan_ozellikleri} loop. Keyed by name (Project.storeFeatures stores names).
export async function getStoreFeatureNameRuMap(
  companyId: string
): Promise<Record<string, string>> {
  const rows = await prisma.storeFeatureOption.findMany({
    where: { companyId, nameRu: { not: null } },
    select: { name: true, nameRu: true },
  });
  const map: Record<string, string> = {};
  for (const row of rows) {
    if (row.nameRu) map[row.name] = row.nameRu;
  }
  return map;
}
