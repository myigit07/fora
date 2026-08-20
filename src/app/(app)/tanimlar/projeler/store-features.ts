// "Dükkan özellikleri" for the Proje Kartı. A project stores the subset that
// applies to it as a JSON array of option NAMES (Project.storeFeatures). The set
// of options is the per-company StoreFeatureOption catalog (managed from /admin);
// DEFAULT_STORE_FEATURES in src/lib/catalog-provisioning.ts seeds every company
// with a starter list (+ Russian names). Mirrors site-features.ts exactly — the
// former hardcoded "8.2 DÜKKAN ÖZELLİKLERİ" static text in the Word template is
// now data-backed. Keeping the label as the stored key keeps the data portable.
//
// Client-safe (no prisma import) so client components can reuse this helper.

// Narrows an unknown JSON value (Project.storeFeatures) to a de-duplicated string
// array. It intentionally does NOT restrict to any fixed vocabulary (mirroring
// parseSiteFeatures) so company-specific StoreFeatureOption names — including
// admin-added ones and ones later deactivated — are preserved rather than
// silently dropped from the Proje Kartı display and the contract loop.
export function parseStoreFeatures(value: unknown): string[] {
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
