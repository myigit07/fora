import { SALE_COLUMNS, INSTALLMENT_COLUMNS } from "@/lib/excel/sale-import-columns";
import { COMMISSION_RATE } from "../sale-schema";

export type ReferenceApartment = {
  id: string;
  unitNo: string;
  status: "MUSAIT" | "SATILDI" | "REZERVE";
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
  listPriceEur?: number;
  companyDiscountEur?: number;
  agentCommissionDiscountEur?: number;
  commissionRatePercent?: number;
  extraWorksAmountEur?: number;
  notes?: string;
  installments?: ParsedInstallment[];
  salePriceEur?: number;
  commissionAmountEur?: number;
  basePriceEur?: number;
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

    const listPriceEur = parseNumber(raw[SALE_COLUMNS.listPriceEur]);
    if (listPriceEur === null || listPriceEur <= 0) {
      errors.push("Liste Fiyatı pozitif bir sayı olmalıdır.");
    }

    const companyDiscountEur = parseNumber(raw[SALE_COLUMNS.companyDiscountEur]) ?? 0;
    if (companyDiscountEur < 0) errors.push("Firma İndirimi negatif olamaz.");

    let agentCommissionDiscountEur =
      parseNumber(raw[SALE_COLUMNS.agentCommissionDiscountEur]) ?? 0;
    if (agentCommissionDiscountEur < 0) errors.push("Komisyon İndirimi negatif olamaz.");
    if (!agent) {
      agentCommissionDiscountEur = 0;
    } else if (
      listPriceEur !== null &&
      agentCommissionDiscountEur > listPriceEur * COMMISSION_RATE
    ) {
      errors.push("Komisyon İndirimi, komisyon tutarından büyük olamaz.");
    }

    const extraWorksAmountEur = parseNumber(raw[SALE_COLUMNS.extraWorksAmountEur]) ?? 0;
    if (extraWorksAmountEur < 0) errors.push("Ek İşler Tutarı negatif olamaz.");

    let salePriceEur: number | undefined;
    if (listPriceEur !== null) {
      salePriceEur = listPriceEur - companyDiscountEur - agentCommissionDiscountEur;
      if (salePriceEur <= 0) {
        errors.push("İndirimler liste fiyatından büyük olamaz.");
      }
    }

    const relatedInstallmentRaws = installmentRawRows.filter(
      (r) => parseNumber(r[INSTALLMENT_COLUMNS.saleSiraNo]) === rowIndex
    );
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
      listPriceEur: listPriceEur ?? undefined,
      companyDiscountEur,
      agentCommissionDiscountEur,
      extraWorksAmountEur,
      notes: notes || undefined,
      installments,
    };

    if (errors.length === 0 && salePriceEur !== undefined) {
      const commissionAmountEur = agent
        ? listPriceEur! * COMMISSION_RATE - agentCommissionDiscountEur
        : 0;
      result.salePriceEur = salePriceEur;
      result.commissionAmountEur = commissionAmountEur;
      result.basePriceEur = salePriceEur - commissionAmountEur;
      result.commissionRatePercent =
        salePriceEur > 0 ? (commissionAmountEur / salePriceEur) * 100 : 0;
      if (apartment) claimedApartmentIds.add(apartment.id);
      if (siraNoRaw !== null) claimedSiraNos.add(siraNoRaw);
    }

    return result;
  });

  const validCount = rows.filter((r) => r.errors.length === 0).length;
  return { rows, validCount, errorCount: rows.length - validCount };
}
