// "Site özellikleri" for the Proje Kartı. A project stores the subset that
// applies to it as a JSON array of option NAMES (Project.siteFeatures). The set
// of options is now the per-company SiteFeatureOption catalog (managed from
// /admin); DEFAULT_SITE_FEATURES in src/lib/catalog-provisioning.ts seeds every
// company with the original starter list (+ Russian names). Keeping the label as
// the stored key keeps the data self-describing and portable.
//
// Client-safe (no prisma import) so client components can reuse this helper.

// Narrows an unknown JSON value (Project.siteFeatures) to a de-duplicated string
// array. It intentionally does NOT restrict to any fixed vocabulary (mirroring
// parseApartmentFeatures) so company-specific SiteFeatureOption names — including
// admin-added ones and ones later deactivated — are preserved rather than
// silently dropped from the Proje Kartı display and the contract loop.
export function parseSiteFeatures(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of value) {
    if (typeof v === "string" && v.trim().length > 0 && !seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out;
}
