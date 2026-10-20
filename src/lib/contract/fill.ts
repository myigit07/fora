// Phase-2 contract fill engine: maps a Sale's linked records onto the agreed
// docxtemplater tag vocabulary and renders the company's active .docx template.
// Pure/framework-agnostic (no "use server") so both the Satış Kartı page (missing
// -field warning) and the generate server action reuse the exact same mapping.
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import ImageModule from "docxtemplater-image-module-free";
import type { Prisma } from "@/generated/prisma/client";
import { formatEUR } from "@/lib/format";
import { EUR, formatMoney } from "@/lib/money";
import { parseApartmentFeatures } from "@/app/(app)/satislar/apartment-features";
import { parseSiteFeatures } from "@/app/(app)/tanimlar/projeler/site-features";
import { parseStoreFeatures } from "@/app/(app)/tanimlar/projeler/store-features";
import {
  EXPENSE_PAYER_EN_LABELS,
  EXPENSE_PAYER_LABELS,
  EXPENSE_PAYER_RU_LABELS,
} from "@/lib/labels";
import { formatBuyerNameList } from "./buyer-names";
import { formatPhoneForDisplay } from "@/lib/phone";
import { docxZipError } from "@/lib/zip-safety";
import { UserError } from "@/lib/user-error";

// Re-exported so existing importers of the contract-fill module keep working.
export { formatBuyerNameList };

export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

type Decimalish = Prisma.Decimal | number | string;

// Full detail record for ONE buyer. v2: the singular alici_* DETAIL tags
// (uyruk/pasaport/anne-baba adı/adres/telefon/email) that can't be joined across
// multiple buyers are sourced from the contract's FIRST buyer (sortOrder 0). The
// same shape types the bundled top-level customer (the Müşteri Kartı owner).
export type ContractBuyerDetail = {
  name: string;
  nationality: string | null;
  passportNo: string | null;
  motherName: string | null;
  fatherName: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
};

// Structural input shape — any object carrying these fields satisfies it, so the
// Prisma sale results from the page and the action both pass without remapping.
export interface ContractSaleInput {
  salesChannel: string | null;
  salePrice: Decimalish;
  deliveryDelayPenalty: Decimalish | null;
  // Single "kim öder" designation (Alıcı/Satıcı) → top-level {masraf_kim_oder}.
  masrafKimOder: string | null;
  apartmentFeatures: unknown;
  company: {
    name: string;
    address: string | null;
    contactPhones: unknown;
    contactEmails: unknown;
    // Firma Kartı bank accounts → {#firma_banka_hesaplari}. Optional so callers
    // that don't need it (e.g. the page's missing-field check) stay valid; the
    // builders default to [] so the loop renders empty when absent/none.
    // `bankNameBranch` is the DEPRECATED legacy combined field (kept only for the
    // pre-existing rows); the 6 separated fields feed the contract tags.
    bankAccounts?: {
      currency: string;
      bankNameBranch: string | null;
      bankName: string | null;
      branchName: string | null;
      accountName: string | null;
      bankAddress: string | null;
      iban: string;
      swift: string | null;
    }[];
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
    storeFeatures: unknown;
  };
  apartment: {
    id: string;
    unitNo: string;
    floor: number;
    type: string;
    orientation: string | null;
    areaM2: Decimalish;
    // R2 object key for the "Daire planı"; embedded as {%kat_plani} when it's an
    // image (png/jpg). The pure builders never read this — they only flag
    // kat_plani_var from the embeddable-ids set the action supplies.
    planKey: string | null;
  };
  // The parent contract's UNIFORM buyer list (Contract.customers, ordered by
  // sortOrder) — v2's sole buyer set, applied to every apartment in the contract.
  // Feeds the singular joined {alici_ad_soyad}, the {#alicilar} loop, AND the
  // singular alici_* DETAIL tags (from the first buyer). Optional on the shape so
  // callers that only need collectMissingContractFields (no buyers) stay valid; the
  // generate paths always select it. `contract` is null only for legacy pre-v2
  // null-contract sales (which never reach contract generation — the generate
  // actions guard against an empty buyer list).
  // Parent contract id (scalar). The bundled builder uses it to detect a
  // SINGLE-contract bundle for ORTAK mode (v2 CHANGE 3). Optional so callers that
  // only run collectMissingContractFields stay valid.
  contractId?: string | null;
  contract?: {
    // v2 CHANGE 3: the payment mode drives the Toplu template's top-level
    // {#ortak_mi}/{#daire_bazli_mi} branch. Optional — only the bundled generate
    // path selects it (the single-sale/missing-field callers don't need it).
    paymentEntryMode?: string | null;
    // Sözleşme para birimi — tüm para etiketleri bu birimde yazılır ({para_birimi}).
    // Optional: yoksa (eski çağıranlar) EUR.
    currency?: string;
    // The ORTAK shared plan: contract-level installments (contractId set, saleId
    // null). Empty/absent for a DAIRE_BAZLI contract. Only the bundled generate
    // path selects it; the top-level {#taksitler} inside {#ortak_mi} reads it.
    installments?: { installmentNo: number; dueDate: Date; amount: Decimalish }[];
    customers: {
      customerId: string;
      sortOrder: number;
      ownershipPercent: Decimalish | null;
      customer: ContractBuyerDetail;
    }[];
  } | null;
  agent: {
    // id is compared for BUNDLED agent-consistency (identity, not display name —
    // two distinct agents can coincidentally share a name). `agent: true` in the
    // Prisma include already fetches it.
    id: string;
    name: string;
    firmName: string | null;
    phone: string | null;
    legalAddress: string | null;
  } | null;
  // Firma Yetkilisi — the company authority for this sale. Source of {firma_yetkili}.
  companyAuthority: { name: string } | null;
  installments: { installmentNo: number; dueDate: Date; amount: Decimalish }[];
  expenseItems: { expenseItem: string; payer: string; amount: Decimalish }[];
}

function formatDateTr(date: Date | null): string {
  return date ? date.toLocaleDateString("tr-TR") : "";
}

// Turkish-formatted ownership percentage (e.g. 33.33 → "33,33", 50 → "50").
function formatPct(value: number): string {
  return value.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
}

// A contract's uniform buyer list (Contract.customers) ordered by sortOrder.
function contractBuyers(sale: ContractSaleInput) {
  return [...(sale.contract?.customers ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
}

// The FIRST buyer's full detail record (sortOrder 0) — the source for the singular
// alici_* detail tags that can't be joined across buyers (uyruk/pasaport/anne-baba
// adı/adres/telefon/email). Null only when the contract has no buyers (the generate
// actions guard against that upstream).
function primaryBuyerDetail(sale: ContractSaleInput): ContractBuyerDetail | null {
  return contractBuyers(sale)[0]?.customer ?? null;
}

// Maps ONE buyer's full detail onto the v2 {#alicilar} loop fields. v2 templates
// repeat the whole ALICI block per buyer and read the UN-prefixed detail tags
// ({ad_soyad}/{ulke}/{pasaport_no}/{anne_adi}/{baba_adi}/{adres}/{telefon}/{email}).
// The `alici_ad_soyad` + `pay_yuzdesi` keys are kept ONLY for backward compatibility
// with pre-v2 templates still uploaded in R2 (which used {#alicilar}{alici_ad_soyad}
// %{pay_yuzdesi}) — harmless extra keys the v2 templates simply ignore.
function buyerLoopRow(
  c: ContractBuyerDetail,
  payYuzdesi: string,
): Record<string, string> {
  return {
    ad_soyad: c.name,
    ulke: c.nationality ?? "",
    pasaport_no: c.passportNo ?? "",
    anne_adi: c.motherName ?? "",
    baba_adi: c.fatherName ?? "",
    adres: c.address ?? "",
    telefon: formatPhoneForDisplay(c.phone),
    email: c.email ?? "",
    // Backward-compat with pre-v2 uploaded templates.
    alici_ad_soyad: c.name,
    pay_yuzdesi: payYuzdesi,
  };
}

// The {#alicilar} loop rows for ONE sale/apartment: every contract buyer with FULL
// detail (v2 — each buyer gets its own repeated block). Ownership share
// (ContractCustomer.ownershipPercent; even-split when none set) is emitted as the
// backward-compat pay_yuzdesi. v2: sourced ONLY from the uniform Contract.customers
// list — no per-apartment subset, no primary-buyer fallback.
function buildBuyersList(sale: ContractSaleInput): Record<string, string>[] {
  const buyers = contractBuyers(sale);
  const anyPct = buyers.some((b) => b.ownershipPercent != null);
  const even = buyers.length > 0 ? Math.round((100 / buyers.length) * 100) / 100 : 0;
  return buyers.map((b) =>
    buyerLoopRow(b.customer, formatPct(anyPct ? Number(b.ownershipPercent) : even)),
  );
}

// Para etiketleri SÖZLEŞME para biriminde: EUR → eskisi gibi "€ 250.000";
// diğerleri kodla "120.000 USD". Şablonlardaki sabit "EUR"/"евро" metinleri
// şablon tarafında düzenlenir (kod değiştirmez).
function money(value: Decimalish, currency: string = EUR): string {
  return currency === EUR ? formatEUR(Number(value)) : formatMoney(Number(value), currency);
}

function contractCurrency(sale: ContractSaleInput): string {
  return sale.contract?.currency ?? EUR;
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

// The agent record shape that fills the Acente/Emlakçı block.
type ContractAgent = ContractSaleInput["agent"];

// A sale's EFFECTIVE agent for contract purposes: only an "Acente İle Satış" sale
// carries one; every other channel — or an agency sale whose Acente is missing —
// counts as "no agent" (null). Used for the bundled top-level agent + its
// consistency check.
function effectiveAgent(sale: ContractSaleInput): ContractAgent {
  return isAgencySale(sale) && sale.agent ? sale.agent : null;
}

// How to fill a BUNDLED contract's TOP-LEVEL Emlakçı block when the selected sales
// DISAGREE on their agent (the dialog forces one of these; ignored when they agree).
export type BundledAgentChoice = "first" | "empty";

export type BundledAgentResolution = {
  // true when every selected sale shares the same agentId — all the same real agent
  // OR all with no agent. false when they differ (incl. "some have one, some don't").
  consistent: boolean;
  // Whether the top-level {#acente_var} block renders at all.
  acenteVar: boolean;
  // The agent whose fields fill the top-level acente_* tags (null → empty fields).
  agent: ContractAgent;
};

// Resolves the SINGLE top-level agent for a bundled contract + whether the selected
// sales agree on it. Consistency is by agentId (identity), NOT display name.
//   consistent + real agent  → acente_var TRUE with that agent's data
//   consistent + no agent     → acente_var FALSE (block hidden) — matches single-sale direct
//   inconsistent + "first"    → earliest sale-with-an-agent's data (sales arrive contractDate asc)
//   inconsistent + "empty"    → acente_var TRUE but blank fields (block SHOWN for manual fill-in)
// `choice` only applies on the inconsistent path.
export function resolveBundledAgent(
  sales: ContractSaleInput[],
  choice: BundledAgentChoice = "empty"
): BundledAgentResolution {
  const effective = sales.map(effectiveAgent);
  const distinctIds = new Set(effective.map((a) => a?.id ?? null));
  const consistent = distinctIds.size <= 1;

  if (consistent) {
    const agent = effective[0] ?? null;
    return { consistent: true, acenteVar: !!agent, agent };
  }
  if (choice === "first") {
    const agent = effective.find((a) => a != null) ?? null;
    return { consistent: false, acenteVar: !!agent, agent };
  }
  // "empty": Emlakçı block shown, fields blank (kullanıcı Word'de kendisi doldurur).
  return { consistent: false, acenteVar: true, agent: null };
}

// Maps an agent (or null) onto the flat acente_* contract tags. Shared by the
// single-sale builder's inline mapping shape and the bundled top-level block.
function acenteFields(agent: ContractAgent): Record<string, unknown> {
  return {
    acente_var: !!agent,
    acente_adi: agent ? agent.firmName?.trim() || agent.name : "",
    acente_yetkili: agent ? agent.name : "",
    acente_adres: agent ? agent.legalAddress ?? "" : "",
    acente_telefon: agent ? formatPhoneForDisplay(agent.phone) : "",
  };
}

// The acente_* keys stripped from each {#daireler} item — the Emlakçı block now
// lives ONLY at the top level (see buildBundledContractTemplateData).
const DAIRE_ACENTE_KEYS = [
  "acente_var",
  "acente_adi",
  "acente_yetkili",
  "acente_adres",
  "acente_telefon",
] as const;

// Builds the flat + looped data object handed to docxtemplater. Every scalar tag
// is always present (empty string when absent) so nothing throws; loops emit the
// row objects for {#taksitler}/{#masraflar}/{#esyalar}/{#site_ozellikleri}/
// {#dukkan_ozellikleri}.
// Optional name -> translated-name maps used to fill the *_ru / *_en tags inside
// the loops:
//   featureNameRu / featureNameEn           -> {esya_adi_ru} / {esya_adi_en} inside {#esyalar}
//   siteFeatureNameRu / siteFeatureNameEn   -> {ozellik_adi_ru} / {ozellik_adi_en} inside {#site_ozellikleri}
//   storeFeatureNameRu / storeFeatureNameEn -> {ozellik_adi_ru} / {ozellik_adi_en} inside {#dukkan_ozellikleri}
// Sözleşme dili (TR / TR-RU / TR-EN) only chooses WHICH template file is filled;
// the data is language-agnostic — every generation fills BOTH the *_ru and *_en
// tags, and a template simply uses the ones it contains. Any omitted/blank entry
// renders "" (never breaks rendering).
export type CatalogNameMaps = {
  featureNameRu?: Record<string, string>;
  siteFeatureNameRu?: Record<string, string>;
  storeFeatureNameRu?: Record<string, string>;
  featureNameEn?: Record<string, string>;
  siteFeatureNameEn?: Record<string, string>;
  storeFeatureNameEn?: Record<string, string>;
};

// imagePlanApartmentIds: the set of apartment ids the ACTION has confirmed carry
// an EMBEDDABLE (image, not PDF) floor plan — the pure builder only reads this set
// (no bytes, no I/O) to flag {#kat_plani_var}; the {%kat_plani} value is the
// apartment id, which the action's images map is keyed by.
export function buildContractTemplateData(
  sale: ContractSaleInput,
  names?: CatalogNameMaps,
  imagePlanApartmentIds?: ReadonlySet<string>
): Record<string, unknown> {
  const agency = isAgencySale(sale) ? sale.agent : null;
  // Singular detail tags come from the contract's first buyer (v2 — no Sale.customer).
  const buyer = primaryBuyerDetail(sale);
  const currency = contractCurrency(sale);
  const penalty =
    sale.deliveryDelayPenalty != null && Number(sale.deliveryDelayPenalty) > 0
      ? money(sale.deliveryDelayPenalty, currency)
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

    // Alıcı (Customer). v2: the singular {alici_ad_soyad} is ALL contract buyers
    // joined Turkish-style ("A ve B" / "A, B ve C"), for templates that don't use
    // the {#alicilar} loop. The other alici_* detail fields stay singular — the
    // contract's FIRST buyer (passport/uyruk etc. can't be joined across buyers).
    alici_ad_soyad: formatBuyerNameList(contractBuyers(sale).map((b) => b.customer.name)),
    // {#alicilar} — every contract buyer with name + ownership % (uniform list).
    alicilar: buildBuyersList(sale),
    alici_ulke: buyer?.nationality ?? "",
    alici_pasaport_no: buyer?.passportNo ?? "",
    alici_anne_adi: buyer?.motherName ?? "",
    alici_baba_adi: buyer?.fatherName ?? "",
    alici_adres: buyer?.address ?? "",
    alici_telefon: formatPhoneForDisplay(buyer?.phone),
    alici_email: buyer?.email ?? "",

    // Acente (only for Acente İle Satış; blank otherwise, never an error).
    // acente_var flags whether this is an agency sale so the template can wrap
    // its whole Emlakçı/Acente block in {#acente_var}...{/acente_var} and hide it
    // entirely for direct sales (same pattern as {#kat_plani_var}).
    acente_var: !!agency,
    // acente_yetkili = the Acente's "Sahibi" (Agent.name), NOT the sale-level
    // "Acente Temsilcisi" (Sale.agencyRepName, which no longer feeds the contract).
    acente_adi: agency ? agency.firmName?.trim() || agency.name : "",
    acente_yetkili: agency ? agency.name : "",
    acente_adres: agency ? agency.legalAddress ?? "" : "",
    acente_telefon: agency ? formatPhoneForDisplay(agency.phone) : "",

    // Satıcı (Firma). firma_yetkili = the sale's "Firma Yetkilisi"
    // (companyAuthority), chosen from the company's Firma Yetkilileri pool — NOT
    // the Satış Temsilcisi (contract-level İlk/Güncel), which is a distinct role.
    firma_adi: sale.company.name,
    firma_yetkili: sale.companyAuthority?.name ?? "",
    firma_adres: sale.company.address ?? "",
    firma_telefon: formatPhoneForDisplay(firstString(sale.company.contactPhones)),
    firma_email: firstString(sale.company.contactEmails),

    // Fiyat / teslim (Step 7 fields).
    satis_fiyati: money(sale.salePrice, currency),
    // Sözleşme para birimi kodu ("EUR"/"USD"/"TRY"). Not: {#firma_banka_hesaplari}
    // döngüsü içindeki {para_birimi} hesabın kendi birimidir (döngü kapsamı gölgeler).
    para_birimi: currency,
    teslim_tarihi: formatDateTr(sale.project.plannedCompletionDate),
    gecikme_ceza_tutari: penalty,
    // Sale-level general-expense payer designation (Alıcı/Satıcı). Used OUTSIDE
    // the {#masraflar} loop; inside the loop {masraf_kim_oder} is the per-line
    // SaleExpenseItem.payer (loop scope shadows this top-level value).
    masraf_kim_oder: sale.masrafKimOder
      ? EXPENSE_PAYER_LABELS[sale.masrafKimOder] ?? sale.masrafKimOder
      : "",
    // Russian word for the sale-level payer → {masraf_kim_oder_ru} on the Russian
    // side of a bilingual template. Empty when unset (nullGetter never throws).
    masraf_kim_oder_ru: sale.masrafKimOder
      ? EXPENSE_PAYER_RU_LABELS[sale.masrafKimOder] ?? ""
      : "",
    // English word for the same → {masraf_kim_oder_en} (TR-EN templates).
    masraf_kim_oder_en: sale.masrafKimOder
      ? EXPENSE_PAYER_EN_LABELS[sale.masrafKimOder] ?? ""
      : "",

    // Loops.
    taksitler: [...sale.installments]
      .sort((a, b) => a.installmentNo - b.installmentNo)
      .map((i) => ({
        taksit_tarihi: formatDateTr(i.dueDate),
        taksit_tutari: money(i.amount, currency),
      })),
    masraflar: sale.expenseItems.map((e) => ({
      masraf_adi: e.expenseItem,
      masraf_kim_oder: EXPENSE_PAYER_LABELS[e.payer] ?? e.payer,
      // Russian per-line payer for a bilingual masraf table ({masraf_kim_oder_ru}
      // inside {#masraflar}). Additive — blank/unused when the template's masraf
      // table has no Russian payer column.
      masraf_kim_oder_ru: EXPENSE_PAYER_RU_LABELS[e.payer] ?? "",
      masraf_kim_oder_en: EXPENSE_PAYER_EN_LABELS[e.payer] ?? "",
      masraf_tutari: money(e.amount, currency),
    })),
    // Only "Var" items — the stored array already holds only the included ones.
    // esya_adi_ru / esya_adi_en = the option's Russian / English name (blank when
    // unmapped/not set).
    esyalar: parseApartmentFeatures(sale.apartmentFeatures).map((name) => ({
      esya_adi: name,
      esya_adi_ru: names?.featureNameRu?.[name] ?? "",
      esya_adi_en: names?.featureNameEn?.[name] ?? "",
    })),
    // Only checked project site features. ozellik_adi_ru / ozellik_adi_en =
    // Russian / English name (blank when unmapped/not set).
    site_ozellikleri: parseSiteFeatures(sale.project.siteFeatures).map((name) => ({
      ozellik_adi: name,
      ozellik_adi_ru: names?.siteFeatureNameRu?.[name] ?? "",
      ozellik_adi_en: names?.siteFeatureNameEn?.[name] ?? "",
    })),
    // Only checked project store (Dükkan) features — project-level, same shape as
    // {#site_ozellikleri}. ozellik_adi_ru = Russian name (blank when unset). The
    // template's former hardcoded "8.2 DÜKKAN ÖZELLİKLERİ" static list is now
    // data-backed via this loop.
    dukkan_ozellikleri: parseStoreFeatures(sale.project.storeFeatures).map((name) => ({
      ozellik_adi: name,
      ozellik_adi_ru: names?.storeFeatureNameRu?.[name] ?? "",
      ozellik_adi_en: names?.storeFeatureNameEn?.[name] ?? "",
    })),
    // Firma (company-level) bank accounts — same for every apartment. Empty
    // array when the company has none, so the loop just renders no rows. The 6
    // separated fields; {banka_adi} falls back to the deprecated combined
    // bankNameBranch for the pre-existing row that predates the split.
    firma_banka_hesaplari: (sale.company.bankAccounts ?? []).map((b) => ({
      banka_adi: b.bankName ?? b.bankNameBranch ?? "",
      sube_adi: b.branchName ?? "",
      swift_kodu: b.swift ?? "",
      hesap_adi: b.accountName ?? "",
      iban: b.iban,
      banka_adres: b.bankAddress ?? "",
      para_birimi: b.currency,
    })),

    // Kat planı (single-sale). kat_plani_var gates the {#kat_plani_var} block so
    // {%kat_plani} only renders when an embeddable image plan exists; kat_plani is
    // the apartment id, the key into the action's images map.
    kat_plani_var: imagePlanApartmentIds?.has(sale.apartment.id) ?? false,
    kat_plani: sale.apartment.id,
    // Defensive: always an array so a template that (unexpectedly) uses a
    // {#kat_planlari} loop in the single-sale layout never leaves the tags as
    // unresolved literal text. The single-sale template normally uses
    // {#kat_plani_var}{%kat_plani}{/kat_plani_var} instead, so this stays empty.
    kat_planlari: [] as Array<Record<string, unknown>>,
  };
}

// Builds the data object for a BUNDLED ("Toplu Sözleşme") template covering all
// of a customer's apartments. Customer + firma + AGENT fields are singular at the
// top (same across the customer's sales); each apartment becomes one {#daireler}
// element carrying its OWN per-sale fields + nested taksitler/masraflar/esyalar/
// site_ozellikleri — produced by reusing buildContractTemplateData unchanged, so
// there is zero mapping duplication.
//
// Emlakçı/Acente: the block is TOP-LEVEL (matching the single-sale template layout),
// resolved once via resolveBundledAgent across the selected sales — so the per-daire
// acente_* keys are STRIPPED from each {#daireler} item. `agentChoice` is only
// consulted when the sales disagree on their agent (the dialog forces it); see
// resolveBundledAgent. (Even a not-yet-updated template that still references
// {acente_*} INSIDE {#daireler} keeps working: docxtemplater falls back to the
// top-level scope, so it shows the single resolved agent for every daire.)
export function buildBundledContractTemplateData(
  customer: ContractBuyerDetail,
  sales: ContractSaleInput[],
  names?: CatalogNameMaps,
  imagePlanApartmentIds?: ReadonlySet<string>,
  agentChoice?: BundledAgentChoice
): Record<string, unknown> {
  const daireler = sales.map((sale, index) => {
    const built = buildContractTemplateData(sale, names, imagePlanApartmentIds);
    // Emlakçı artık üst seviyede → daire içi acente_* alanlarını kaldır.
    for (const key of DAIRE_ACENTE_KEYS) delete built[key];
    return {
      ...built,
      daire_sira: String(index + 1),
      // true for every apartment EXCEPT the last one — lets a template wrap a
      // page-break paragraph in {#son_daire_degil}...{/son_daire_degil} so the
      // break fires BETWEEN apartments but not after the final one (no trailing
      // blank page).
      son_daire_degil: index < sales.length - 1,
    };
  });

  // Single top-level Emlakçı block resolved across the selected sales (identity by
  // agentId). acenteFields() gives the field values; acente_var is overridden with
  // the resolution's flag so the "empty" choice keeps the block SHOWN but blank.
  const agentResolution = resolveBundledAgent(sales, agentChoice);
  const acente = {
    ...acenteFields(agentResolution.agent),
    acente_var: agentResolution.acenteVar,
  };

  // Floor plans go in a SEPARATE final loop (not inside {#daireler}) so they land
  // at the very END of the doc, one page per apartment, in daire_sira order —
  // only apartments with an embeddable image plan. daire_baslik keeps the sira
  // number even after filtering; kat_plani is the apartment id (images-map key).
  const katPlaniItems = sales
    .map((sale, index) => ({ sale, index }))
    .filter(({ sale }) => imagePlanApartmentIds?.has(sale.apartment.id) ?? false);
  const kat_planlari = katPlaniItems.map(({ sale, index }, filteredIndex) => ({
    daire_baslik: `${index + 1}. Daire — ${sale.project.name} / ${sale.apartment.unitNo}`,
    kat_plani: sale.apartment.id,
    // true for every floor plan EXCEPT the last in THIS (filtered) loop — mirrors
    // son_daire_degil: lets the template wrap the page-break paragraph in
    // {#son_kat_plani_degil}...{/son_kat_plani_degil} so a break fires BETWEEN
    // plans but not after the final one (no trailing blank page). Computed on the
    // FILTERED list (only apartments with an embeddable image plan), not the raw
    // sales index, so "last" means the last plan actually rendered.
    son_kat_plani_degil: filteredIndex < katPlaniItems.length - 1,
  }));

  // Firma fields are identical across the customer's sales — hoist them from the
  // first built daire so the mapping logic lives in exactly one place. (firma_
  // yetkili stays INSIDE the loop: it's the per-sale Satış Temsilcisi.)
  const shared: Record<string, unknown> = daireler[0] ?? {};
  const pick = (key: string): string =>
    typeof shared[key] === "string" ? (shared[key] as string) : "";

  // Toplam satış fiyatı birim bazında: farklı para birimleri toplanmaz. Tek birimde
  // (normal durum) "€ 688.483"; Müşteri Kartı'ndan farklı birimli sözleşmeler
  // birlikte üretilirse "€ 250.000 + 120.000 USD".
  const totalsByCurrency = new Map<string, number>();
  for (const s of sales) {
    const c = contractCurrency(s);
    totalsByCurrency.set(c, (totalsByCurrency.get(c) ?? 0) + Number(s.salePrice));
  }
  const toplamSatisText = [...totalsByCurrency]
    .map(([c, total]) => money(total, c))
    .join(" + ");
  const bundleCurrencies = [...totalsByCurrency.keys()];

  // Top-level {#alicilar} = the buyer UNION across all bundled daireler, distinct by
  // customerId in first-seen order. v2: within one contract the buyer list is
  // uniform, so a single-contract bundle's union == that contract's list; a bundle
  // spanning several contracts (Müşteri Kartı) unions their lists. Percentage is
  // left blank at the contract level (it can differ per contract) — each
  // {#daireler} element carries its OWN {#alicilar} with the real shares.
  const unionSeen = new Set<string>();
  const unionBuyers: ContractBuyerDetail[] = [];
  for (const s of sales) {
    for (const b of contractBuyers(s)) {
      if (!unionSeen.has(b.customerId)) {
        unionSeen.add(b.customerId);
        unionBuyers.push(b.customer);
      }
    }
  }
  const unionNames = unionBuyers.map((c) => c.name);
  // v2: the Toplu top-level {#alicilar} carries FULL detail per distinct buyer
  // (was name-only). Pay left blank at the contract level (it can differ per
  // contract); the (now removed from the v2 template) per-daire loop would carry
  // the real shares.
  const alicilarUnion = unionBuyers.map((c) => buyerLoopRow(c, ""));

  // v2 CHANGE 3 — ODEME MODU (top-level, mutually exclusive). ORTAK yalnızca bundle
  // TEK bir gerçek sözleşmeye ait VE o sözleşmenin modu ORTAK ise. Müşteri Kartı'ndan
  // gelen ÇOK-sözleşmeli (veya karışık) toplu üretimde daima DAIRE_BAZLI — farklı
  // sözleşmelerin planları sahte tek "ortak toplam" altında birleştirilmez.
  const contractIds = new Set(sales.map((s) => s.contractId ?? null));
  const singleRealContract = contractIds.size === 1 && !contractIds.has(null);
  const parentContract = sales[0]?.contract ?? null;
  const ortakMi = singleRealContract && parentContract?.paymentEntryMode === "ORTAK";

  // ORTAK fiyat listesi: her daire "D.. : € fiyat" (yalnız ortak_mi bloğunda render
  // edilir; harmlessly populated her zaman). {fiyat} satis_fiyati ile aynı biçim.
  const daireFiyatlari = sales.map((s) => ({
    daire_no: s.apartment.unitNo,
    fiyat: money(s.salePrice, contractCurrency(s)),
  }));
  // ORTAK paylaşımlı taksit planı = sözleşme-seviyesi taksitler (contractId dolu,
  // saleId null). Yalnız ortak_mi iken doldurulur; DAIRE_BAZLI'da üst-seviye
  // {#ortak_mi} bloğu render edilmez, dolayısıyla değer önemsizdir ([]).
  const ortakTaksitler = ortakMi
    ? [...(parentContract?.installments ?? [])]
        .sort((a, b) => a.installmentNo - b.installmentNo)
        .map((i) => ({
          taksit_tarihi: formatDateTr(i.dueDate),
          taksit_tutari: money(i.amount, parentContract?.currency ?? EUR),
        }))
    : [];

  return {
    // Alıcı (singular) — v2: ALL bundled buyers joined Turkish-style. (Other alici_*
    // detail fields stay the card customer's — see note in buildContractTemplateData.)
    alici_ad_soyad: formatBuyerNameList(unionNames),
    // Top-level {#alicilar} — all distinct buyers across the bundle (no % here;
    // per-daire {#alicilar} inside {#daireler} carries the shares).
    alicilar: alicilarUnion,
    alici_ulke: customer.nationality ?? "",
    alici_pasaport_no: customer.passportNo ?? "",
    alici_anne_adi: customer.motherName ?? "",
    alici_baba_adi: customer.fatherName ?? "",
    alici_adres: customer.address ?? "",
    alici_telefon: formatPhoneForDisplay(customer.phone),
    alici_email: customer.email ?? "",

    // Satıcı/Firma (company-level, singular — same company for every sale).
    firma_adi: pick("firma_adi"),
    firma_adres: pick("firma_adres"),
    firma_telefon: pick("firma_telefon"),
    firma_email: pick("firma_email"),
    // The TOPLU template shows Yetkili ONCE in the top-level TARAFLAR section (the
    // "keep Emlakçı/Satış Temsilcisi single" decision). Sourced from the FIRST
    // (earliest contractDate — the sales arrive ordered) included sale's Satış
    // Temsilcisi. Each daire still carries its own {firma_yetkili} inside the loop
    // for templates that vary it per apartment. NOTE: if the customer's sales have
    // different reps this uses the primary/earliest one — a deliberate choice.
    firma_yetkili: pick("firma_yetkili"),
    // Bank accounts are company-level (same for every apartment) — hoist the loop
    // rows from the first built daire (reuses buildContractTemplateData's mapping).
    firma_banka_hesaplari: Array.isArray(shared.firma_banka_hesaplari)
      ? shared.firma_banka_hesaplari
      : [],

    // Emlakçı/Acente (üst seviyede tekil — tekli şablonla birebir). acente_var
    // yalnız tüm dairelerin AYNI acentesi varsa true+veri; hiçbirinde yoksa false;
    // uyuşmazlıkta dialog'un seçimine göre (ilk acente / boş-ama-görünür). Bkz.
    // resolveBundledAgent.
    ...acente,

    // Özet (kolaylık alanları).
    daire_adedi: String(sales.length),
    toplam_satis_fiyati: sales.length > 0 ? toplamSatisText : money(0),
    // Üst seviye sözleşme para birimi (tek birimde o kod; karışıksa "EUR, USD").
    // {#daireler} içindeki {para_birimi} o dairenin sözleşme birimidir.
    para_birimi: bundleCurrencies.length > 0 ? bundleCurrencies.join(", ") : EUR,

    // v2 CHANGE 3 — ödeme modu dalları. Üst-seviye boolean'lar; {#daireler}
    // içindeki {#daire_bazli_mi} docxtemplater scope walk-up ile buraya düşer.
    ortak_mi: ortakMi,
    daire_bazli_mi: !ortakMi,
    // ORTAK bloğu: fiyat listesi + üst-seviye {#taksitler} (paylaşımlı plan).
    daire_fiyatlari: daireFiyatlari,
    taksitler: ortakTaksitler,

    // Her daire kendi tekli alanlarını + iç içe döngülerini taşır. DAIRE_BAZLI
    // modda {#daire_bazli_mi} içindeki {satis_fiyati} + per-sale {#taksitler}
    // buradan; ORTAK modda bunlar gizlenir (satis_fiyati/taksitler yine taşınır
    // ama {#daire_bazli_mi} false olduğu için render edilmez).
    daireler,
    // Tüm kat planları en sonda, ayrı döngüde (bkz. yukarı).
    kat_planlari,
    // true yalnızca gömülebilir görsel planı olan EN AZ BİR daire varsa — türetimi
    // kat_planlari (filtrelenmiş dizi) ile aynı. Şablon, tüm "(EK-2) KAT PLANI"
    // bölümünü (sayfa sonu + başlık + boşluklar) {#kat_planlari_var}...
    // {/kat_planlari_var} ile sarar; hiç plan yoksa bölüm tamamen kaybolur (boş
    // başlık/boş sayfa kalmaz).
    kat_planlari_var: katPlaniItems.length > 0,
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

  // Alıcı — the contract's first buyer (v2; no Sale.customer).
  const buyer = primaryBuyerDetail(sale);
  add(buyer?.nationality ?? null, "Alıcı uyruğu");
  add(buyer?.passportNo ?? null, "Alıcı pasaport no");
  add(buyer?.motherName ?? null, "Alıcı anne adı");
  add(buyer?.fatherName ?? null, "Alıcı baba adı");
  add(buyer?.address ?? null, "Alıcı adresi");
  add(buyer?.phone ?? null, "Alıcı telefonu");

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
  if (!sale.companyAuthority) missing.push("Firma yetkilisi");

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

// Bundled variant: aggregates each sale's missing fields, prefixed with the
// apartment (daire) it belongs to, for the Toplu Sözleşme dialog's non-blocking
// warning. Reuses collectMissingContractFields per sale (no duplicated rules).
export function collectBundledMissingContractFields(
  sales: ContractSaleInput[]
): string[] {
  return sales.flatMap((sale) =>
    collectMissingContractFields(sale).map(
      (label) => `Daire ${sale.apartment.unitNo}: ${label}`
    )
  );
}

// A floor-plan image ready to embed: raw bytes + on-page size in PIXELS (the
// image module converts px→EMU at 96 DPI). The action pre-fetches these from R2
// and computes the fit-to-page size (sharp), so fillContractTemplate stays sync.
export type ContractImage = {
  buffer: Buffer | Uint8Array;
  width: number;
  height: number;
};

// 1x1 transparent PNG — returned for an unexpected/missing {%kat_plani} value so
// the image module never throws (our gating means this normally never happens).
const TRANSPARENT_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

// Fills the template bytes with the data and returns the rendered .docx bytes.
// `nullGetter` returns "" so any template tag outside our vocabulary renders
// blank instead of throwing. The image module is always attached so `{%kat_plani}`
// works; `images` is keyed by apartment id (the {%kat_plani}/kat_plani value).
// When `images` is empty (no floor plans — the current norm), the module is inert
// because {%kat_plani} only renders inside {#kat_plani_var}/{#kat_planlari}, which
// are false/empty, so getImage is never called.
export function fillContractTemplate(
  templateBytes: Uint8Array,
  data: Record<string, unknown>,
  images?: Record<string, ContractImage>
): Uint8Array {
  // A stored template passed the same check on upload; re-check anyway (older
  // uploads predate it) before pizzip inflates anything.
  const zipError = docxZipError(templateBytes);
  if (zipError) throw new UserError(zipError);
  const map = images ?? {};
  const imageModule = new ImageModule({
    centered: true,
    getImage: (tagValue: string) => map[tagValue]?.buffer ?? TRANSPARENT_PNG,
    getSize: (_img, tagValue: string) => {
      const img = map[tagValue];
      return img ? [img.width, img.height] : [1, 1];
    },
  });
  const zip = new PizZip(templateBytes);
  const doc = new Docxtemplater(zip, {
    modules: [imageModule],
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => "",
  });
  doc.render(data);
  return doc.getZip().generate({ type: "uint8array" });
}
