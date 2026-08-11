// Canonical SALE-SPECIFIC "Daire özellikleri" Var/Yok checklist for the Satış
// Kartı. A sale stores the subset agreed in the contract as a JSON array of these
// exact strings (Sale.apartmentFeatures). This is distinct from the Apartment's
// permanent attributes and from the Project's read-only site features — it
// describes what's included in THIS sale's contract. Keeping the label as the
// stored key keeps the data self-describing and portable. Add new items here;
// removing one only hides it from the picker (existing stored values still render).
export const APARTMENT_FEATURES = [
  "Buzdolabı",
  "Çamaşır makinesi",
  "Bulaşık makinesi",
  "Davlumbaz",
  "Ocak",
  "Fırın",
  "Mikrodalga",
  "Ani su ısıtıcı",
  "Odalarda klima",
  "Banyolar yerden ısıtma",
  "Tüm daireler yerden ısıtma",
] as const;

export type ApartmentFeature = (typeof APARTMENT_FEATURES)[number];

// Narrows an unknown JSON value (Sale.apartmentFeatures) to the known features,
// dropping anything not in the canonical list.
export function parseApartmentFeatures(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const allowed = new Set<string>(APARTMENT_FEATURES);
  return value.filter((v): v is string => typeof v === "string" && allowed.has(v));
}
