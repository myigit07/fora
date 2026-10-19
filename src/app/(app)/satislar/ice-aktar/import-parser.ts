import {
  SALE_COLUMNS,
  INSTALLMENT_COLUMNS,
  LEGACY_LIST_PRICE_HEADER,
} from "@/lib/excel/sale-import-columns";
import { roundEur, resolveListPriceNet } from "@/lib/contract/pricing";

export type ReferenceApartment = {
  id: string;
  unitNo: string;
  status: "MUSAIT" | "SATILDI" | "REZERVE";
  /** Daire Kartı list price — a differing Excel Brüt marks the row as manual. */
  listPriceEur: number | null;
};
export type ReferenceProject = {
  id: string;
  name: string;
  apartments: ReferenceApartment[];
};
export type ReferenceAgent = {
  id: string;
  name: string;
};

export type ParsedInstallment = {
  installmentNo: number;
  dueDate: Date;
  amountEur: number;
};

export type ValidatedSaleRow = {
  rowIndex: number;
  errors: string[];
  projectId?: string;
  projectName?: string;
  apartmentId?: string;
  unitNo?: string;
  customerName?: string;
  customerNationality?: string;
  agentId?: string | null;
  agentName?: string | null;
  contractDate?: Date;
  listPriceGrossEur?: number;
  listPriceGrossManual?: boolean;
  listPriceNetEur?: number;
  listPriceNetManual?: boolean;
  salePriceEur?: number;
  commissionAmountEur?: number;
  extraWorksAmountEur?: number;
  notes?: string;
  installments?: ParsedInstallment[];
};

export function parseExcelDate(value: unknown): Date | null {
  if (value instanceof Date && !isNaN(value.getTime())) return value;
  if (typeof value === "number") {
    const ms = Math.round((value - 25569) * 86400 * 1000);
    const d = new Date(ms);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    const dmy = trimmed.match(/^(\d{1,2})[.\/](\d{1,2})[.\/](\d{4})$/);
    if (dmy) {
      const [, d, m, y] = dmy;
      const date = new Date(Number(y), Number(m) - 1, Number(d));
      return isNaN(date.getTime()) ? null : date;
    }
    const iso = new Date(trimmed);
    return isNaN(iso.getTime()) ? null : iso;
  }
  return null;
}

function parseNumber(value: unknown): number | null {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value.replace(",", "."));
    return isNaN(n) ? null : n;
  }
  return null;
}

function norm(value: unknown): string {
  return String(value ?? "").trim();
}

export function validateImportRows(
  saleRawRows: Record<string, unknown>[],
  installmentRawRows: Record<string, unknown>[],
  references: { projects: ReferenceProject[]; agents: ReferenceAgent[] }
): { rows: ValidatedSaleRow[]; validCount: number; errorCount: number } {
  const claimedApartmentIds = new Set<string>();
  const claimedSiraNos = new Set<number>();

  // Group installment rows by their sale's Sıra No once (O(n)) instead of
  // scanning the whole Taksitler sheet for every sale row (O(sales × installments)).
  const installmentsBySiraNo = new Map<number, Record<string, unknown>[]>();
  for (const r of installmentRawRows) {
    const key = parseNumber(r[INSTALLMENT_COLUMNS.saleSiraNo]);
    if (key === null) continue;
    const list = installmentsBySiraNo.get(key);
    if (list) list.push(r);
    else installmentsBySiraNo.set(key, [r]);
  }

  const rows: ValidatedSaleRow[] = saleRawRows.map((raw) => {
    const errors: string[] = [];

    const siraNoRaw = parseNumber(raw[SALE_COLUMNS.siraNo]);
    const rowIndex = siraNoRaw ?? -1;
    if (siraNoRaw === null) {
      errors.push("Sıra No gereklidir.");
    } else if (claimedSiraNos.has(siraNoRaw)) {
      errors.push(`Sıra No ${siraNoRaw} tekrarlanmış.`);
    }

    const projectName = norm(raw[SALE_COLUMNS.projectName]);
    const unitNo = norm(raw[SALE_COLUMNS.unitNo]);
    const customerName = norm(raw[SALE_COLUMNS.customerName]);
    const customerNationality = norm(raw[SALE_COLUMNS.customerNationality]);
    // "Acente Adı" is the current header; also accept the legacy "Emlakçı Adı"
    // header so pre-rename Excel templates still import correctly.
    const agentNameRaw = norm(raw[SALE_COLUMNS.agentName] ?? raw["Emlakçı Adı"]);
    const notes = norm(raw[SALE_COLUMNS.notes]);

    let project: ReferenceProject | undefined;
    if (!projectName) {
      errors.push("Proje Adı gereklidir.");
    } else {
      project = references.projects.find(
        (p) => p.name.trim().toLocaleLowerCase("tr") === projectName.toLocaleLowerCase("tr")
      );
      if (!project) errors.push(`Proje bulunamadı: "${projectName}".`);
    }

    let apartment: ReferenceApartment | undefined;
    if (!unitNo) {
      errors.push("Daire No gereklidir.");
    } else if (project) {
      apartment = project.apartments.find(
        (a) => a.unitNo.trim().toLocaleLowerCase("tr") === unitNo.toLocaleLowerCase("tr")
      );
      if (!apartment) {
        errors.push(`Daire bulunamadı: "${unitNo}".`);
      } else if (claimedApartmentIds.has(apartment.id)) {
        errors.push(`Daire "${unitNo}" bu içe aktarımda başka bir satırda kullanılmış.`);
      } else if (apartment.status !== "MUSAIT") {
        errors.push(`Daire "${unitNo}" müsait değil.`);
      }
    }

    if (!customerName) {
      errors.push("Müşteri Adı gereklidir.");
    }

    let agent: ReferenceAgent | undefined;
    if (agentNameRaw) {
      agent = references.agents.find(
        (a) => a.name.trim().toLocaleLowerCase("tr") === agentNameRaw.toLocaleLowerCase("tr")
      );
      if (!agent) errors.push(`Acente bulunamadı: "${agentNameRaw}".`);
    }

    const contractDate = parseExcelDate(raw[SALE_COLUMNS.contractDate]);
    if (!contractDate) errors.push("Sözleşme Tarihi geçersiz veya eksik.");

    // Fiyat modeli: Satış Fiyatı + Komisyon doğrudan girilir; Net boşsa Brüt × 0,85.
    // İndirim/baz fiyat saklanmaz (pricing.ts'ten türetilir), negatif indirim serbest.
    const listPriceGrossEur = parseNumber(
      raw[SALE_COLUMNS.listPriceGrossEur] ?? raw[LEGACY_LIST_PRICE_HEADER],
    );
    if (listPriceGrossEur === null || listPriceGrossEur <= 0) {
      errors.push("Liste Fiyatı (Brüt) pozitif bir sayı olmalıdır.");
    }

    const listPriceNetRaw = parseNumber(raw[SALE_COLUMNS.listPriceNetEur]);
    const listPriceNetManual = listPriceNetRaw !== null;
    if (listPriceNetRaw !== null && listPriceNetRaw <= 0) {
      errors.push("Liste Fiyatı (Net) pozitif bir sayı olmalıdır.");
    }

    const salePriceEur = parseNumber(raw[SALE_COLUMNS.salePriceEur]);
    if (salePriceEur === null || salePriceEur <= 0) {
      errors.push("Satış Fiyatı pozitif bir sayı olmalıdır.");
    }

    const commissionAmountEur = parseNumber(raw[SALE_COLUMNS.commissionAmountEur]) ?? 0;
    if (commissionAmountEur < 0) errors.push("Komisyon Tutarı negatif olamaz.");
    if (!agent && commissionAmountEur > 0) {
      errors.push("Komisyon Tutarı yalnız acenteli satışta girilebilir.");
    }

    const extraWorksAmountEur = parseNumber(raw[SALE_COLUMNS.extraWorksAmountEur]) ?? 0;
    if (extraWorksAmountEur < 0) errors.push("Ek İşler Tutarı negatif olamaz.");

    const relatedInstallmentRaws = [...(installmentsBySiraNo.get(rowIndex) ?? [])];
    const installments: ParsedInstallment[] = [];
    relatedInstallmentRaws
      .sort((a, b) => {
        const na = parseNumber(a[INSTALLMENT_COLUMNS.installmentNo]) ?? 0;
        const nb = parseNumber(b[INSTALLMENT_COLUMNS.installmentNo]) ?? 0;
        return na - nb;
      })
      .forEach((instRaw, idx) => {
        const dueDate = parseExcelDate(instRaw[INSTALLMENT_COLUMNS.dueDate]);
        const amountEur = parseNumber(instRaw[INSTALLMENT_COLUMNS.amountEur]);
        if (!dueDate || amountEur === null || amountEur <= 0) {
          errors.push(`Taksit ${idx + 1}: vade tarihi veya tutar geçersiz.`);
          return;
        }
        installments.push({ installmentNo: idx + 1, dueDate, amountEur });
      });

    const result: ValidatedSaleRow = {
      rowIndex,
      errors,
      projectId: project?.id,
      projectName: project?.name,
      apartmentId: apartment?.id,
      unitNo: apartment?.unitNo,
      customerName: customerName || undefined,
      customerNationality: customerNationality || undefined,
      agentId: agent?.id ?? null,
      agentName: agent?.name ?? null,
      contractDate: contractDate ?? undefined,
      extraWorksAmountEur,
      notes: notes || undefined,
      installments,
    };

    if (errors.length === 0 && listPriceGrossEur !== null && salePriceEur !== null) {
      const gross = roundEur(listPriceGrossEur);
      result.listPriceGrossEur = gross;
      result.listPriceGrossManual =
        apartment?.listPriceEur == null || roundEur(apartment.listPriceEur) !== gross;
      result.listPriceNetEur = resolveListPriceNet(gross, listPriceNetRaw ?? 0, listPriceNetManual);
      result.listPriceNetManual = listPriceNetManual;
      result.salePriceEur = roundEur(salePriceEur);
      result.commissionAmountEur = roundEur(commissionAmountEur);
      if (apartment) claimedApartmentIds.add(apartment.id);
      if (siraNoRaw !== null) claimedSiraNos.add(siraNoRaw);
    }

    return result;
  });

  const validCount = rows.filter((r) => r.errors.length === 0).length;
  return { rows, validCount, errorCount: rows.length - validCount };
}
