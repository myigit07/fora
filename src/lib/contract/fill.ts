// Phase-2 contract fill engine: maps a Sale's linked records onto the agreed
// docxtemplater tag vocabulary and renders the company's active .docx template.
// Pure/framework-agnostic (no "use server") so both the Satış Kartı page (missing
// -field warning) and the generate server action reuse the exact same mapping.
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import type { Prisma } from "@/generated/prisma/client";
import { formatEUR } from "@/lib/format";
import { parseApartmentFeatures } from "@/app/(app)/satislar/apartment-features";
import { parseSiteFeatures } from "@/app/(app)/tanimlar/projeler/site-features";
import { EXPENSE_PAYER_LABELS } from "@/lib/labels";

export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

type Decimalish = Prisma.Decimal | number | string;

// Structural input shape — any object carrying these fields satisfies it, so the
// Prisma sale results from the page and the action both pass without remapping.
export interface ContractSaleInput {
  salesChannel: string | null;
  salePriceEur: Decimalish;
  deliveryDelayPenaltyEur: Decimalish | null;
  apartmentFeatures: unknown;
  company: {
    name: string;
    address: string | null;
    contactPhones: unknown;
    contactEmails: unknown;
  };
  project: {
    name: string;
    province: string | null;
    district: string | null;
    neighborhood: string | null;
    ada: string | null;
    parsel: string | null;
    address: string | null;
    plannedCompletionDate: Date | null;
    siteFeatures: unknown;
  };
  apartment: {
    unitNo: string;
    floor: number;
    type: string;
    orientation: string | null;
    areaM2: Decimalish;
  };
  customer: {
    name: string;
    nationality: string | null;
    passportNo: string | null;
    motherName: string | null;
    fatherName: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
  };
  agent: {
    name: string;
    firmName: string | null;
    phone: string | null;
    legalAddress: string | null;
  } | null;
  salesManager: { name: string } | null;
  installments: { installmentNo: number; dueDate: Date; amountEur: Decimalish }[];
  expenseItems: { expenseItem: string; payer: string; amountEur: Decimalish }[];
}

function formatDateTr(date: Date | null): string {
  return date ? date.toLocaleDateString("tr-TR") : "";
}

function money(value: Decimalish): string {
  return formatEUR(Number(value));
}

// First non-empty string from a JSON array value (Company.contactPhones/emails).
function firstString(value: unknown): string {
  if (!Array.isArray(value)) return "";
  const found = value.find((v) => typeof v === "string" && v.trim().length > 0);
  return typeof found === "string" ? found.trim() : "";
}

// Commission is driven by salesChannel (see computeSalePricing); the Acente block
// is only populated for the "Acente İle Satış" channel.
function isAgencySale(sale: ContractSaleInput): boolean {
  return sale.salesChannel === "ACENTE_ILE";
}

// Builds the flat + looped data object handed to docxtemplater. Every scalar tag
// is always present (empty string when absent) so nothing throws; loops emit the
// row objects for {#taksitler}/{#masraflar}/{#esyalar}/{#site_ozellikleri}.
export function buildContractTemplateData(
  sale: ContractSaleInput
): Record<string, unknown> {
  const agency = isAgencySale(sale) ? sale.agent : null;
  const penalty =
    sale.deliveryDelayPenaltyEur != null && Number(sale.deliveryDelayPenaltyEur) > 0
      ? money(sale.deliveryDelayPenaltyEur)
      : "";

  return {
    // Gayrimenkul (Apartment + Project; Ada/Parsel/Adres from Project).
    proje_adi: sale.project.name,
    daire_no: sale.apartment.unitNo,
    kat: String(sale.apartment.floor),
    daire_tipi: sale.apartment.type,
    cephe: sale.apartment.orientation ?? "",
    brut_alan: String(sale.apartment.areaM2),
    il: sale.project.province ?? "",
    ilce: sale.project.district ?? "",
    mahalle: sale.project.neighborhood ?? "",
    ada: sale.project.ada ?? "",
    parsel: sale.project.parsel ?? "",
    adres: sale.project.address ?? "",

    // Alıcı (Customer).
    alici_ad_soyad: sale.customer.name,
    alici_ulke: sale.customer.nationality ?? "",
    alici_pasaport_no: sale.customer.passportNo ?? "",
    alici_anne_adi: sale.customer.motherName ?? "",
    alici_baba_adi: sale.customer.fatherName ?? "",
    alici_adres: sale.customer.address ?? "",
    alici_telefon: sale.customer.phone ?? "",
    alici_email: sale.customer.email ?? "",

    // Acente (only for Acente İle Satış; blank otherwise, never an error).
    // acente_yetkili = the Acente's "Sahibi" (Agent.name), NOT the sale-level
    // "Acente Temsilcisi" (Sale.agencyRepName, which no longer feeds the contract).
    acente_adi: agency ? agency.firmName?.trim() || agency.name : "",
    acente_yetkili: agency ? agency.name : "",
    acente_adres: agency ? agency.legalAddress ?? "" : "",
    acente_telefon: agency ? agency.phone ?? "" : "",

    // Satıcı (Firma). firma_yetkili = the sale's own "Satış Temsilcisi"
    // (salesManager) — the user who represented the company in THIS sale.
    firma_adi: sale.company.name,
    firma_yetkili: sale.salesManager?.name ?? "",
    firma_adres: sale.company.address ?? "",
    firma_telefon: firstString(sale.company.contactPhones),
    firma_email: firstString(sale.company.contactEmails),

    // Fiyat / teslim (Step 7 fields).
    satis_fiyati: money(sale.salePriceEur),
    teslim_tarihi: formatDateTr(sale.project.plannedCompletionDate),
    gecikme_ceza_tutari: penalty,

    // Loops.
    taksitler: [...sale.installments]
      .sort((a, b) => a.installmentNo - b.installmentNo)
      .map((i) => ({
        taksit_tarihi: formatDateTr(i.dueDate),
        taksit_tutari: money(i.amountEur),
      })),
    masraflar: sale.expenseItems.map((e) => ({
      masraf_adi: e.expenseItem,
      masraf_kim_oder: EXPENSE_PAYER_LABELS[e.payer] ?? e.payer,
      masraf_tutari: money(e.amountEur),
    })),
    // Only "Var" items — the stored array already holds only the included ones.
    esyalar: parseApartmentFeatures(sale.apartmentFeatures).map((name) => ({
      esya_adi: name,
    })),
    // Only checked project site features.
    site_ozellikleri: parseSiteFeatures(sale.project.siteFeatures).map((name) => ({
      ozellik_adi: name,
    })),
  };
}

// Contract-relevant fields that are commonly required but may be empty. Returns a
// human-readable Turkish list for a NON-blocking warning (the output is an
// editable Word doc, so generation is never hard-blocked on these).
export function collectMissingContractFields(sale: ContractSaleInput): string[] {
  const missing: string[] = [];
  const add = (value: unknown, label: string) => {
    if (typeof value !== "string" || value.trim().length === 0) missing.push(label);
  };

  // Alıcı
  add(sale.customer.nationality, "Alıcı uyruğu");
  add(sale.customer.passportNo, "Alıcı pasaport no");
  add(sale.customer.motherName, "Alıcı anne adı");
  add(sale.customer.fatherName, "Alıcı baba adı");
  add(sale.customer.address, "Alıcı adresi");
  add(sale.customer.phone, "Alıcı telefonu");

  // Gayrimenkul
  add(sale.apartment.orientation, "Daire cephesi");
  add(sale.project.province, "Proje ili");
  add(sale.project.district, "Proje ilçesi");
  add(sale.project.neighborhood, "Proje mahallesi");
  add(sale.project.ada, "Ada");
  add(sale.project.parsel, "Parsel");
  add(sale.project.address, "Proje adresi");

  // Firma (Satıcı)
  add(sale.company.address, "Firma adresi");
  add(firstString(sale.company.contactPhones), "Firma telefonu");
  add(firstString(sale.company.contactEmails), "Firma e-postası");
  if (!sale.salesManager) missing.push("Firma yetkilisi (Satış Temsilcisi)");

  // Teslim
  if (!sale.project.plannedCompletionDate) missing.push("Proje teslim tarihi");

  // Acente (only when relevant)
  if (isAgencySale(sale)) {
    if (!sale.agent) missing.push("Acente");
    add(sale.agent?.name ?? null, "Acente yetkilisi");
    add(sale.agent?.phone ?? null, "Acente telefonu");
    add(sale.agent?.legalAddress ?? null, "Acente adresi");
  }

  return missing;
}

// Fills the template bytes with the data and returns the rendered .docx bytes.
// `nullGetter` returns "" so any template tag outside our vocabulary renders
// blank instead of throwing.
export function fillContractTemplate(
  templateBytes: Uint8Array,
  data: Record<string, unknown>
): Uint8Array {
  const zip = new PizZip(templateBytes);
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => "",
  });
  doc.render(data);
  return doc.getZip().generate({ type: "uint8array" });
}
