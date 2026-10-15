import { prisma } from "@/lib/prisma";
import type { CatalogNameMaps } from "./fill";

// Builds the { optionName -> translated name } maps for a company's three
// feature catalogs, used to fill the contract's *_ru / *_en loop tags:
//   ApartmentFeatureOption → {esya_adi_ru} / {esya_adi_en}   ({#esyalar})
//   SiteFeatureOption      → {ozellik_adi_ru} / {ozellik_adi_en} ({#site_ozellikleri})
//   StoreFeatureOption     → {ozellik_adi_ru} / {ozellik_adi_en} ({#dukkan_ozellikleri})
// Both languages are always loaded — the chosen Sözleşme dili only selects the
// template file, never the data (see CatalogNameMaps in fill.ts). Keyed by option
// NAME (Sale.apartmentFeatures / Project.siteFeatures / storeFeatures store names);
// only non-null translations are included, so a missing one renders "". Not pure
// (reads the DB) — kept out of fill.ts so that module stays framework-agnostic.
export async function getCatalogNameMaps(companyId: string): Promise<CatalogNameMaps> {
  const select = { name: true, nameRu: true, nameEn: true } as const;
  const [features, siteFeatures, storeFeatures] = await Promise.all([
    prisma.apartmentFeatureOption.findMany({ where: { companyId }, select }),
    prisma.siteFeatureOption.findMany({ where: { companyId }, select }),
    prisma.storeFeatureOption.findMany({ where: { companyId }, select }),
  ]);
  const toMap = (
    rows: Array<{ name: string; nameRu: string | null; nameEn: string | null }>,
    field: "nameRu" | "nameEn"
  ) => {
    const map: Record<string, string> = {};
    for (const row of rows) {
      const value = row[field];
      if (value) map[row.name] = value;
    }
    return map;
  };
  return {
    featureNameRu: toMap(features, "nameRu"),
    featureNameEn: toMap(features, "nameEn"),
    siteFeatureNameRu: toMap(siteFeatures, "nameRu"),
    siteFeatureNameEn: toMap(siteFeatures, "nameEn"),
    storeFeatureNameRu: toMap(storeFeatures, "nameRu"),
    storeFeatureNameEn: toMap(storeFeatures, "nameEn"),
  };
}
