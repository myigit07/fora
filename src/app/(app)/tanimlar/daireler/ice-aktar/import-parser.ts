import {
  APARTMENT_COLUMNS,
  LEGACY_APARTMENT_LIST_PRICE_HEADER,
} from "@/lib/excel/apartment-import-columns";

export type ReferenceProject = {
  id: string;
  name: string;
  // Projede halihazırda kullanılan daire numaraları (yeni-oluştur: aynı no reddedilir).
  unitNos: string[];
};

export type ApartmentImportReferences = {
  projects: ReferenceProject[];
  // Şirket kataloğu (isimle eşleşir; katalogda olmayan değer reddedilir).
  typeOptions: string[];
  facadeOptions: string[];
};

export type ValidatedApartmentRow = {
  rowIndex: number;
  errors: string[];
  projectId?: string;
  projectName?: string;
  unitNo?: string;
  floor?: number;
  type?: string;
  orientation?: string | null;
  areaM2?: number;
  netAreaM2?: number | null;
  bathroomCount?: number | null;
  balconyCount?: number | null;
  listPriceEur?: number | null;
  status?: "MUSAIT" | "REZERVE";
};

function norm(value: unknown): string {
  return String(value ?? "").trim();
}

function parseNumber(value: unknown): number | null {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value.replace(/\./g, "").replace(",", "."));
    return isNaN(n) ? null : n;
  }
  return null;
}

// Kat ve adet gibi tam-sayı alanlar için: binlik ayırıcı beklenmez, virgül ondalık.
function parseIntStrict(value: unknown): number | null {
  if (typeof value === "number") return Number.isInteger(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value.trim().replace(",", "."));
    return Number.isInteger(n) ? n : null;
  }
  return null;
}

function eqTr(a: string, b: string): boolean {
  return a.toLocaleLowerCase("tr") === b.toLocaleLowerCase("tr");
}

// Durum: "Müsait"/"Rezerve" (etiket) veya "MUSAIT"/"REZERVE" (enum). Boş → MUSAIT.
// "Satıldı"/"SATILDI" reddedilir (gerçek satıştan türetilir).
function parseStatus(raw: string): "MUSAIT" | "REZERVE" | "SATILDI" | null {
  if (!raw) return "MUSAIT";
  const v = raw.toLocaleLowerCase("tr");
  if (v === "müsait" || v === "musait") return "MUSAIT";
  if (v === "rezerve") return "REZERVE";
  if (v === "satıldı" || v === "satildi") return "SATILDI";
  return null;
}

export function validateApartmentRows(
  rawRows: Record<string, unknown>[],
  references: ApartmentImportReferences
): { rows: ValidatedApartmentRow[]; validCount: number; errorCount: number } {
  const claimedSiraNos = new Set<number>();
  // (projectId, unitNo) çiftini bu içe aktarım içinde de tekilleştir.
  const claimedUnits = new Set<string>();

  const rows: ValidatedApartmentRow[] = rawRows.map((raw, idx) => {
    const errors: string[] = [];

    const siraNoRaw = parseNumber(raw[APARTMENT_COLUMNS.siraNo]);
    // Sıra No yoksa satır konumundan türet (kullanıcıya referans için).
    const rowIndex = siraNoRaw ?? idx + 1;
    if (siraNoRaw !== null && claimedSiraNos.has(siraNoRaw)) {
      errors.push(`Sıra No ${siraNoRaw} tekrarlanmış.`);
    }

    const projectName = norm(raw[APARTMENT_COLUMNS.projectName]);
    const unitNo = norm(raw[APARTMENT_COLUMNS.unitNo]);
    const typeName = norm(raw[APARTMENT_COLUMNS.type]);
    const facadeName = norm(raw[APARTMENT_COLUMNS.orientation]);

    let project: ReferenceProject | undefined;
    if (!projectName) {
      errors.push("Proje Adı gereklidir.");
    } else {
      project = references.projects.find((p) => eqTr(p.name, projectName));
      if (!project) errors.push(`Proje bulunamadı: "${projectName}".`);
    }

    if (!unitNo) {
      errors.push("Daire No gereklidir.");
    } else if (project) {
      const key = `${project.id}::${unitNo.toLocaleLowerCase("tr")}`;
      if (project.unitNos.some((u) => eqTr(u, unitNo))) {
        errors.push(`Daire No "${unitNo}" bu projede zaten var.`);
      } else if (claimedUnits.has(key)) {
        errors.push(`Daire No "${unitNo}" bu içe aktarımda tekrarlanmış.`);
      }
    }

    const floor = parseIntStrict(raw[APARTMENT_COLUMNS.floor]);
    if (floor === null) errors.push("Kat tam sayı olmalıdır.");

    if (!typeName) {
      errors.push("Tip gereklidir.");
    } else if (!references.typeOptions.some((t) => eqTr(t, typeName))) {
      errors.push(`Tip katalogda bulunamadı: "${typeName}".`);
    }

    let orientation: string | null = null;
    if (facadeName) {
      const match = references.facadeOptions.find((f) => eqTr(f, facadeName));
      if (!match) {
        errors.push(`Cephe katalogda bulunamadı: "${facadeName}".`);
      } else {
        orientation = match;
      }
    }

    const areaM2 = parseNumber(raw[APARTMENT_COLUMNS.areaM2]);
    if (areaM2 === null || areaM2 <= 0) {
      errors.push("Brüt m² pozitif bir sayı olmalıdır.");
    }

    let netAreaM2: number | null = null;
    const netRaw = raw[APARTMENT_COLUMNS.netAreaM2];
    if (norm(netRaw) !== "") {
      const n = parseNumber(netRaw);
      if (n === null || n <= 0) errors.push("Net m² pozitif bir sayı olmalıdır.");
      else netAreaM2 = n;
    }

    let bathroomCount: number | null = null;
    const bathRaw = raw[APARTMENT_COLUMNS.bathroomCount];
    if (norm(bathRaw) !== "") {
      const n = parseIntStrict(bathRaw);
      if (n === null || n < 0) errors.push("Banyo Adedi negatif olmayan tam sayı olmalıdır.");
      else bathroomCount = n;
    }

    let balconyCount: number | null = null;
    const balcRaw = raw[APARTMENT_COLUMNS.balconyCount];
    if (norm(balcRaw) !== "") {
      const n = parseIntStrict(balcRaw);
      if (n === null || n < 0) errors.push("Balkon Adedi negatif olmayan tam sayı olmalıdır.");
      else balconyCount = n;
    }

    let listPriceEur: number | null = null;
    const priceRaw =
      raw[APARTMENT_COLUMNS.listPriceEur] ?? raw[LEGACY_APARTMENT_LIST_PRICE_HEADER];
    if (norm(priceRaw) !== "") {
      const n = parseNumber(priceRaw);
      if (n === null || n < 0) errors.push("Liste Fiyatı (Brüt) negatif olamaz.");
      else listPriceEur = n;
    }

    const statusParsed = parseStatus(norm(raw[APARTMENT_COLUMNS.status]));
    let status: "MUSAIT" | "REZERVE" | undefined;
    if (statusParsed === null) {
      errors.push('Durum yalnız "Müsait" veya "Rezerve" olabilir.');
    } else if (statusParsed === "SATILDI") {
      errors.push('"Satıldı" durumu içe aktarmayla verilemez (satıştan türetilir).');
    } else {
      status = statusParsed;
    }

    const result: ValidatedApartmentRow = {
      rowIndex,
      errors,
      projectId: project?.id,
      projectName: project?.name,
      unitNo: unitNo || undefined,
      floor: floor ?? undefined,
      type: typeName || undefined,
      orientation,
      areaM2: areaM2 ?? undefined,
      netAreaM2,
      bathroomCount,
      balconyCount,
      listPriceEur,
      status,
    };

    if (errors.length === 0) {
      if (siraNoRaw !== null) claimedSiraNos.add(siraNoRaw);
      if (project && unitNo) {
        claimedUnits.add(`${project.id}::${unitNo.toLocaleLowerCase("tr")}`);
      }
    }

    return result;
  });

  const validCount = rows.filter((r) => r.errors.length === 0).length;
  return { rows, validCount, errorCount: rows.length - validCount };
}
