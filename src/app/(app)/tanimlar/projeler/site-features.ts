// Canonical "Site özellikleri" list for the Proje Kartı. A project stores the
// subset that applies to it as a JSON array of these exact strings
// (Project.siteFeatures). Keeping the label as the stored key keeps the data
// self-describing and portable. Add new amenities here; removing one only hides
// it from the picker (existing stored values still render).
export const SITE_FEATURES = [
  "Kapalı otopark",
  "Açık otopark",
  "Kapalı yüzme havuzu",
  "Açık yüzme havuzu",
  "Fitness/spor salonu",
  "7/24 güvenlik",
  "Kamera sistemi",
  "Çocuk oyun alanı",
  "Sosyal tesis/clubhouse",
  "Jeneratör",
  "Kreş",
  "Sauna",
  "Türk hamamı",
  "Tenis kortu",
  "Basketbol sahası",
  "Yürüyüş parkuru",
  "Engelli erişimi",
  "Elektrikli araç şarj istasyonu",
  "Concierge/resepsiyon",
  "Peyzaj/yeşil alan",
] as const;

export type SiteFeature = (typeof SITE_FEATURES)[number];

// Narrows an unknown JSON value (Project.siteFeatures) to the known features,
// dropping anything not in the canonical list.
export function parseSiteFeatures(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const allowed = new Set<string>(SITE_FEATURES);
  return value.filter((v): v is string => typeof v === "string" && allowed.has(v));
}
