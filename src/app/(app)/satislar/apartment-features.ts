// SALE-SPECIFIC "Daire özellikleri" selection helpers. A sale stores the subset
// agreed in the contract as a JSON array of the selected option NAMES on
// Sale.apartmentFeatures (only the included ones). The set of possible options is
// now the per-company ApartmentFeatureOption catalog (managed from /admin);
// DEFAULT_APARTMENT_FEATURES in src/lib/catalog-provisioning.ts seeds every
// company with the original starter list. This is distinct from the Apartment's
// permanent attributes and from the Project's read-only site features.
//
// Client-safe (no prisma import) so client components can reuse these helpers.

// UI/transport sentinel for the "none of the above" choice on the required
// multi-select. It never reaches storage — the form maps it to an empty array.
export const NO_FEATURES_VALUE = "__yok__";

// Narrows an unknown JSON value (Sale.apartmentFeatures) to a de-duplicated
// string array. It intentionally does NOT restrict to any fixed vocabulary so
// that (a) historical values stay intact and (b) company-specific catalog names
// (including ones later deactivated) are preserved rather than silently dropped.
export function parseApartmentFeatures(value: unknown): string[] {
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

// Maps a form selection (which may contain the NO_FEATURES_VALUE sentinel and/or
// duplicates) to the array of real feature names to store. "Yok" / empty -> [].
export function toStoredApartmentFeatures(selection: readonly string[]): string[] {
  return parseApartmentFeatures(
    selection.filter((s) => s && s !== NO_FEATURES_VALUE)
  );
}
