"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/guards";
import {
  assertPaymentCurrencyAllowed,
  getDailyRates,
  getPaymentCurrencyOptions,
  eurSourceAuditNote,
  paymentDbFields,
  resolvePaymentForWrite,
} from "@/lib/payments";
import { createAuditLog, toAuditJsonWithCurrency } from "@/lib/audit-log";
import { sendWhatsAppNotification } from "@/lib/whatsapp-notify";
import { tahsilatEklendi, komisyonOdendi } from "@/lib/notification-templates";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import {
  uploadFile,
  getFileBytes,
  DOCX_ONLY_TYPES,
  MAX_DOCX_SIZE_BYTES,
} from "@/lib/storage";
import {
  buildContractTemplateData,
  fillContractTemplate,
} from "@/lib/contract/fill";
import { getCatalogNameMaps } from "@/lib/contract/feature-name-maps";
import {
  CONTRACT_LANGUAGE_FILE_SUFFIX,
  CONTRACT_LANGUAGE_LABELS,
  parseContractLanguage,
} from "@/lib/contract/language";
import type { ContractLanguage } from "@/generated/prisma/client";
import { buildFloorPlanImages } from "@/lib/contract/floor-plan";
import { saleBuyerDisplayName, type SaleBuyersShape } from "@/lib/contract/buyer-names";
import { CONTRACT_CANCELLED_ERROR, isContractCancelled } from "@/lib/contract/cancellation";
import {
  collectionSchema,
  extraWorksCollectionSchema,
  commissionPaymentSchema,
  saleExpenseItemSchema,
  saleApartmentFeaturesSchema,
  paymentFormSchema,
  type CollectionFormValues,
  type ExtraWorksCollectionFormValues,
  type CommissionPaymentFormValues,
  type PaymentFormValues,
  type SaleExpenseItemValues,
  type SaleApartmentFeaturesValues,
} from "./schema";
import { actionErrorMessage } from "@/lib/action-error";
import { UserError } from "@/lib/user-error";

async function getOwnedSale(saleId: string, companyId: string) {
  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    include: {
      // v2: buyer name(s) from the contract's uniform buyer list.
      // paymentEntryMode is read to reject per-Sale collection writes on an ORTAK
      // contract (tahsilat there is contract-level, not per-daire).
      contract: {
        select: {
          paymentEntryMode: true,
          // Sözleşme para birimi — ödemeler bu birime çevrilerek borçtan düşer.
          currency: true,
          // Kilitli kur: Manuel Karşılıkta TCMB yoksa EUR değeri için yedek.
          eurRate: true,
          // Faz 5c read-only lock — every mutation on this sale checks it.
          cancelledAt: true,
          customers: {
            orderBy: { sortOrder: "asc" },
            select: { customer: { select: { name: true } } },
          },
        },
      },
      apartment: { select: { unitNo: true } },
      project: { select: { name: true } },
      agent: { select: { name: true } },
    },
  });
  if (!sale || sale.companyId !== companyId) {
    return null;
  }
  return sale;
}

/** Denetim kaydına, EUR değeri sözleşme kuruyla hesaplandıysa not ekler. */
function withEurNote(
  json: ReturnType<typeof toAuditJsonWithCurrency>,
  payment: { eurFromContractRate: boolean }
) {
  if (!payment.eurFromContractRate || !json || typeof json !== "object" || Array.isArray(json)) return json;
  return { ...json, ...eurSourceAuditNote(payment) };
}

/** Satışın sözleşmesinin kilitli kuru (sözleşme→EUR); sözleşmesiz satış → 1 (EUR). */
function lockedRate(sale: { contract: { eurRate: unknown } | null }): number {
  return sale.contract ? Number(sale.contract.eurRate) : 1;
}

function saleAuditLabel(sale: SaleBuyersShape & { apartment: { unitNo: string } }) {
  return `${saleBuyerDisplayName(sale)} - ${sale.apartment.unitNo}`;
}

function serializeCollection(collection: {
  id: string;
  // v2: Collection.saleId is nullable (ORTAK collections attach to the Contract).
  // Sale-card collections always carry a saleId; the wider type just tracks schema.
  saleId: string | null;
  collectionDate: Date;
  amountEur: unknown;
  contractAmount: unknown;
  originalAmount: unknown;
  originalCurrency: string;
  exchangeRateType: string;
  exchangeRate: unknown;
  contractRate: unknown;
  paymentMethod: string;
  notes: string | null;
}) {
  return {
    id: collection.id,
    saleId: collection.saleId,
    collectionDate: collection.collectionDate,
    // Gerçek EUR (tahsilat günü kuru) ve borçtan düşen sözleşme-birimi tutarı.
    amountEur: Number(collection.amountEur),
    contractAmount: Number(collection.contractAmount),
    originalAmount: Number(collection.originalAmount),
    originalCurrency: collection.originalCurrency,
    exchangeRateType: collection.exchangeRateType,
    exchangeRate:
      collection.exchangeRate === null ? null : Number(collection.exchangeRate),
    contractRate:
      collection.contractRate === null ? null : Number(collection.contractRate),
    paymentMethod: collection.paymentMethod,
    notes: collection.notes,
  };
}

export type SerializedCollection = ReturnType<typeof serializeCollection>;

async function getOwnedCollection(saleId: string, collectionId: string, companyId: string) {
  const sale = await getOwnedSale(saleId, companyId);
  if (!sale) return null;
  const collection = await prisma.collection.findUnique({
    where: { id: collectionId },
  });
  if (!collection || collection.saleId !== saleId) return null;
  return { sale, collection };
}

// ── Ödeme formu (tahsilat / komisyon ödemesi / ek iş tahsilatı) ──────────────
// Formun hedefi: bir daire (Sale) ya da ORTAK sözleşme (Contract).
export type PaymentTarget = { saleId: string } | { contractId: string };

async function targetContract(target: PaymentTarget, companyId: string) {
  if ("contractId" in target) {
    const c = await prisma.contract.findFirst({
      where: { id: target.contractId, companyId },
      select: { currency: true, eurRate: true },
    });
    return c ? { currency: c.currency, eurRate: Number(c.eurRate) } : null;
  }
  const sale = await getOwnedSale(target.saleId, companyId);
  if (!sale) return null;
  return {
    currency: sale.contract?.currency ?? "EUR",
    eurRate: sale.contract ? Number(sale.contract.eurRate) : 1,
  };
}

/**
 * Diyalog açılırken: sözleşme para birimi + seçilebilir ödeme para birimleri
 * (firma kataloğu ∩ TCMB; `keepCurrency` = düzenlenen kaydın mevcut birimi).
 */
export async function getPaymentFormContext(target: PaymentTarget, keepCurrency?: string) {
  try {
    const user = await requirePermission("payment.write");
    const contract = await targetContract(target, user.companyId);
    if (!contract) return { error: "Sözleşme bulunamadı." };
    const currencyOptions = await getPaymentCurrencyOptions(user.companyId, [
      contract.currency,
      ...(keepCurrency ? [keepCurrency] : []),
    ]);
    return { success: true as const, contractCurrency: contract.currency, currencyOptions };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:getPaymentFormContext") };
  }
}

/**
 * Canlı önizleme — kayıtla AYNI çözücü (resolvePaymentForWrite). Eksik elle
 * giriş hata değil, `missing` ile bildirilir; TCMB durumu elle giriş alanlarını
 * açmak için döner.
 */
export async function previewPayment(target: PaymentTarget, input: PaymentFormValues) {
  try {
    const user = await requirePermission("payment.write");
    const contract = await targetContract(target, user.companyId);
    if (!contract) return { error: "Sözleşme bulunamadı." };
    const parsed = paymentFormSchema.safeParse(input);
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    const rates = await getDailyRates(parsed.data.date, parsed.data.originalCurrency, contract.currency);
    try {
      const r = await resolvePaymentForWrite(parsed.data, contract.currency, rates, contract.eurRate);
      return {
        success: true as const,
        contractCurrency: contract.currency,
        contractAmount: r.contractAmount,
        amountEur: r.amountEur,
        exchangeRateType: r.exchangeRateType,
        tcmbStatus: r.tcmbStatus,
        rateDate: r.rateDate,
        eurFromContractRate: r.eurFromContractRate,
      };
    } catch (e) {
      // resolvePaymentAmounts'un "karşılığı girin" hataları: eksik elle giriş.
      return {
        missing: actionErrorMessage(e, "satislar/[id]/actions:previewPayment"),
        tcmbStatus: rates.tcmbStatus,
        contractCurrency: contract.currency,
      };
    }
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:previewPayment") };
  }
}

export async function createCollection(
  saleId: string,
  input: CollectionFormValues
) {
  try {
    const user = await requirePermission("payment.write");
    const sale = await getOwnedSale(saleId, user.companyId);
    if (!sale) return { error: "Satış bulunamadı." };
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };

    // Defense-in-depth: an ORTAK-mode contract keeps its taksit/tahsilat at the
    // Contract level (saleId null, contractId set). A per-Sale collection on such
    // a sale is invisible on the Sözleşme Kartı and corrupts the contract's
    // Kalan/Ortak Tahsilat totals, so reject it here regardless of any UI gap.
    if (sale.contract?.paymentEntryMode === "ORTAK") {
      return {
        error:
          "Bu daire, ORTAK ödeme planlı bir sözleşmeye ait. Tahsilat daire bazında değil, sözleşme seviyesinde girilir — lütfen Sözleşme Kartı'ndaki \"Tahsilat Ekle\" butonunu kullanın.",
      };
    }

    const parsed = collectionSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;
    const contractCurrency = sale.contract?.currency ?? "EUR";
    await assertPaymentCurrencyAllowed(user.companyId, data.originalCurrency, [contractCurrency]);
    const payment = await resolvePaymentForWrite(data, contractCurrency, undefined, lockedRate(sale));

    const created = await prisma.collection.create({
      data: {
        saleId,
        collectionDate: data.date,
        ...paymentDbFields(payment),
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
      },
    });

    revalidatePath("/satislar");
    if (sale.contractId) revalidatePath(`/sozlesmeler/${sale.contractId}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "COLLECTION_ADDED",
      entityType: "COLLECTION",
      entityId: created.id,
      entityName: saleAuditLabel(sale),
      newValues: withEurNote(toAuditJsonWithCurrency(created, contractCurrency), payment),
    });

    await sendWhatsAppNotification(
      user.companyId,
      "TAHSILAT_EKLENDI",
      tahsilatEklendi({
        project: sale.project.name,
        unit: sale.apartment.unitNo,
        customer: saleBuyerDisplayName(sale),
        amount: payment.contractAmount,
        currency: contractCurrency,
        amountEur: payment.amountEur,
        method: PAYMENT_METHOD_LABELS[data.paymentMethod] ?? data.paymentMethod,
        date: data.date,
      })
    );

    return { success: true as const, collection: serializeCollection(created) };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:createCollection") };
  }
}

export async function updateCollection(
  saleId: string,
  collectionId: string,
  input: CollectionFormValues
) {
  try {
    const user = await requirePermission("payment.write");
    const owned = await getOwnedCollection(saleId, collectionId, user.companyId);
    if (!owned) return { error: "Tahsilat bulunamadı." };
    const { sale, collection: existing } = owned;
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };

    const parsed = collectionSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;
    const contractCurrency = sale.contract?.currency ?? "EUR";
    await assertPaymentCurrencyAllowed(user.companyId, data.originalCurrency, [
      contractCurrency,
      existing.originalCurrency,
    ]);
    const payment = await resolvePaymentForWrite(data, contractCurrency, undefined, lockedRate(sale));

    const updated = await prisma.collection.update({
      where: { id: collectionId },
      data: {
        collectionDate: data.date,
        ...paymentDbFields(payment),
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
      },
    });

    revalidatePath("/satislar");
    if (sale.contractId) revalidatePath(`/sozlesmeler/${sale.contractId}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "COLLECTION",
      entityId: collectionId,
      entityName: saleAuditLabel(sale),
      oldValues: toAuditJsonWithCurrency(existing, contractCurrency),
      newValues: withEurNote(toAuditJsonWithCurrency(updated, contractCurrency), payment),
    });

    return { success: true as const, collection: serializeCollection(updated) };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:updateCollection") };
  }
}

export async function deleteCollection(saleId: string, collectionId: string) {
  try {
    const user = await requirePermission("payment.write");
    const owned = await getOwnedCollection(saleId, collectionId, user.companyId);
    if (!owned) return { error: "Tahsilat bulunamadı." };
    const { sale, collection: existing } = owned;
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };

    await prisma.collection.delete({ where: { id: collectionId } });

    revalidatePath("/satislar");
    if (sale.contractId) revalidatePath(`/sozlesmeler/${sale.contractId}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "DELETE",
      entityType: "COLLECTION",
      entityId: collectionId,
      entityName: saleAuditLabel(sale),
      oldValues: toAuditJsonWithCurrency(existing, sale.contract?.currency ?? "EUR"),
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:deleteCollection") };
  }
}

// Sözleşme (contract-level) tahsilatı — ORTAK modda tahsilat tek bir daireye
// değil Contract'a bağlanır (saleId null, contractId set). createCollection'ın
// (sale-düzeyi) contract-düzeyi ikizidir; aynı şema + kur-çevirme mantığını kullanır.
// YALNIZ ORTAK sözleşmede: Daire Bazlı sözleşmenin tahsilatı daire seviyesindedir;
// orada sözleşme-seviyesi bir kayıt hiçbir tabloda görünmez ve Kalan/rapor
// toplamlarını bozar (createCollection'daki ORTAK reddinin aynası).
export async function createContractCollection(
  contractId: string,
  input: CollectionFormValues
) {
  try {
    const user = await requirePermission("payment.write");
    const contract = await prisma.contract.findFirst({
      where: { id: contractId, companyId: user.companyId },
      select: {
        id: true,
        contractNumber: true,
        currency: true,
        cancelledAt: true,
        eurRate: true,
        paymentEntryMode: true,
        customers: {
          orderBy: { sortOrder: "asc" },
          select: { customer: { select: { name: true } } },
        },
        sales: {
          orderBy: { createdAt: "asc" },
          take: 1,
          select: { project: { select: { name: true } } },
        },
      },
    });
    if (!contract) return { error: "Sözleşme bulunamadı." };
    if (isContractCancelled(contract)) return { error: CONTRACT_CANCELLED_ERROR };
    if (contract.paymentEntryMode !== "ORTAK") {
      return {
        error:
          "Bu sözleşme Daire Bazlı ödeme planlı. Tahsilat sözleşme seviyesinde değil, daire bazında girilir — lütfen ilgili dairenin Tahsilatlar tablosundaki \"Tahsilat Ekle\" butonunu kullanın.",
      };
    }

    const parsed = collectionSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;
    await assertPaymentCurrencyAllowed(user.companyId, data.originalCurrency, [contract.currency]);
    const payment = await resolvePaymentForWrite(data, contract.currency, undefined, Number(contract.eurRate));

    const created = await prisma.collection.create({
      data: {
        contractId,
        collectionDate: data.date,
        ...paymentDbFields(payment),
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
      },
    });

    revalidatePath(`/sozlesmeler/${contractId}`);
    revalidatePath("/satislar");

    const buyerNames =
      contract.customers.map((c) => c.customer.name).join(", ") || "-";
    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "COLLECTION_ADDED",
      entityType: "COLLECTION",
      entityId: created.id,
      entityName: `Sözleşme ${contract.contractNumber}`,
      newValues: withEurNote(toAuditJsonWithCurrency(created, contract.currency), payment),
    });

    await sendWhatsAppNotification(
      user.companyId,
      "TAHSILAT_EKLENDI",
      tahsilatEklendi({
        project: contract.sales[0]?.project.name ?? "-",
        unit: `Sözleşme ${contract.contractNumber}`,
        customer: buyerNames,
        amount: payment.contractAmount,
        currency: contract.currency,
        amountEur: payment.amountEur,
        method: PAYMENT_METHOD_LABELS[data.paymentMethod] ?? data.paymentMethod,
        date: data.date,
      })
    );

    return { success: true as const, collection: serializeCollection(created) };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:createContractCollection") };
  }
}

// ORTAK (sözleşme seviyesi) tahsilatı düzenle / sil. Yalnız O TEK satır yazılır:
// daire payları hiçbir yerde saklanmaz (ekranda/raporda okunurken hesaplanır),
// dolayısıyla burada dağıtım ya da daire-düzeyi yazma YOKTUR. Kayıt bu
// sözleşmeye ait (contractId eşleşir) ve hiçbir daireye bağlı değil (saleId
// null) olmalı — bu yol bir daire tahsilatına dokunamaz.
async function getOwnedContractCollection(
  contractId: string,
  collectionId: string,
  companyId: string
) {
  const contract = await prisma.contract.findFirst({
    where: { id: contractId, companyId },
    select: { id: true, contractNumber: true, currency: true, eurRate: true, cancelledAt: true },
  });
  if (!contract) return null;
  const collection = await prisma.collection.findUnique({ where: { id: collectionId } });
  if (!collection || collection.contractId !== contractId || collection.saleId !== null) return null;
  return { contract, collection };
}

export async function updateContractCollection(
  contractId: string,
  collectionId: string,
  input: CollectionFormValues
) {
  try {
    const user = await requirePermission("payment.write");
    const owned = await getOwnedContractCollection(contractId, collectionId, user.companyId);
    if (!owned) return { error: "Tahsilat bulunamadı." };
    const { contract, collection: existing } = owned;
    if (isContractCancelled(contract)) return { error: CONTRACT_CANCELLED_ERROR };

    const parsed = collectionSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;
    await assertPaymentCurrencyAllowed(user.companyId, data.originalCurrency, [
      contract.currency,
      existing.originalCurrency,
    ]);
    const payment = await resolvePaymentForWrite(data, contract.currency, undefined, Number(contract.eurRate));

    const updated = await prisma.collection.update({
      where: { id: collectionId },
      data: {
        collectionDate: data.date,
        ...paymentDbFields(payment),
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
      },
    });

    revalidatePath(`/sozlesmeler/${contractId}`);
    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "COLLECTION",
      entityId: collectionId,
      entityName: `Sözleşme ${contract.contractNumber}`,
      oldValues: toAuditJsonWithCurrency(existing, contract.currency),
      newValues: withEurNote(toAuditJsonWithCurrency(updated, contract.currency), payment),
    });

    return { success: true as const, collection: serializeCollection(updated) };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:updateContractCollection") };
  }
}

export async function deleteContractCollection(contractId: string, collectionId: string) {
  try {
    const user = await requirePermission("payment.write");
    const owned = await getOwnedContractCollection(contractId, collectionId, user.companyId);
    if (!owned) return { error: "Tahsilat bulunamadı." };
    const { contract, collection: existing } = owned;
    if (isContractCancelled(contract)) return { error: CONTRACT_CANCELLED_ERROR };

    await prisma.collection.delete({ where: { id: collectionId } });

    revalidatePath(`/sozlesmeler/${contractId}`);
    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "DELETE",
      entityType: "COLLECTION",
      entityId: collectionId,
      entityName: `Sözleşme ${contract.contractNumber}`,
      oldValues: toAuditJsonWithCurrency(existing, contract.currency),
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:deleteContractCollection") };
  }
}

export async function createExtraWorksCollection(
  saleId: string,
  input: ExtraWorksCollectionFormValues
) {
  try {
    const user = await requirePermission("payment.write");
    const sale = await getOwnedSale(saleId, user.companyId);
    if (!sale) return { error: "Satış bulunamadı." };
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };

    const parsed = extraWorksCollectionSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;
    const contractCurrency = sale.contract?.currency ?? "EUR";
    await assertPaymentCurrencyAllowed(user.companyId, data.originalCurrency, [contractCurrency]);
    const payment = await resolvePaymentForWrite(data, contractCurrency, undefined, lockedRate(sale));

    const created = await prisma.extraWorksCollection.create({
      data: {
        saleId,
        collectionDate: data.date,
        ...paymentDbFields(payment),
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
      },
    });

    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "CREATE",
      entityType: "EXTRA_WORKS",
      entityId: created.id,
      entityName: saleAuditLabel(sale),
      newValues: withEurNote(toAuditJsonWithCurrency(created, contractCurrency), payment),
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:createExtraWorksCollection") };
  }
}

export async function createCommissionPayment(
  saleId: string,
  input: CommissionPaymentFormValues
) {
  try {
    const user = await requirePermission("payment.write");
    const sale = await getOwnedSale(saleId, user.companyId);
    if (!sale) return { error: "Satış bulunamadı." };
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };
    return await writeCommissionPayment(user, sale, input);
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:createCommissionPayment") };
  }
}

// Acente Kartı "Komisyon Ödemesi Ekle": daire, kartın acentesinin satışlarından
// seçilir. Sunucu yine doğrular: satış BU firmaya ve BU acenteye ait, AKTİF, kanalı
// ACENTE_ILE, sözleşmesi iptal edilmemiş olmalı. Sonra Satış Kartı ile aynı yazma
// yolu (writeCommissionPayment: para birimi/kur çözümü, denetim kaydı, bildirim).
// ORTAK sözleşmede de ödeme daireye (Sale) bağlanır — komisyon her zaman daire bazlı.
export async function createAgentCommissionPayment(
  agentId: string,
  saleId: string,
  input: CommissionPaymentFormValues
) {
  try {
    const user = await requirePermission("payment.write");
    const sale = await getOwnedSale(saleId, user.companyId);
    if (!sale || sale.agentId !== agentId) return { error: "Bu acenteye ait bir satış bulunamadı." };
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };
    return await writeCommissionPayment(user, sale, input);
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:createAgentCommissionPayment") };
  }
}

type OwnedSale = NonNullable<Awaited<ReturnType<typeof getOwnedSale>>>;
type FinansUser = Awaited<ReturnType<typeof requirePermission>>;

// Komisyon ödemesi oluşturmanın TEK yazma yolu (Satış/Sözleşme Kartı ve Acente
// Kartı). Çağıran yetki + sahiplik + iptal kilidini zaten doğrulamıştır; satışın
// AKTİF ve kanalının ACENTE_ILE olması (komisyon yalnız bu kanala bağlıdır, acente
// varlığına değil) burada, iki giriş noktası için de bir kez kontrol edilir.
async function writeCommissionPayment(
  user: FinansUser,
  sale: OwnedSale,
  input: CommissionPaymentFormValues
) {
  const saleId = sale.id;
  if (sale.status !== "AKTIF") return { error: "Bu satış aktif değil; komisyon ödemesi girilemez." };
  if (sale.salesChannel !== "ACENTE_ILE") {
    return { error: "Komisyon ödemesi yalnız Acente İle Satış kanalındaki satışlara girilebilir." };
  }
  if (!sale.agentId) return { error: "Bu satışa bağlı bir acente yok." };

  const parsed = commissionPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }
  const data = parsed.data;
  const contractCurrency = sale.contract?.currency ?? "EUR";
  await assertPaymentCurrencyAllowed(user.companyId, data.originalCurrency, [contractCurrency]);
  // Komisyon ödemesi tahsilatla aynı mantık: sözleşme biriminde komisyondan
  // düşer (contractAmount), gerçek EUR ödeme günü kuruyla (Karar 2).
  const payment = await resolvePaymentForWrite(data, contractCurrency, undefined, lockedRate(sale));

  const created = await prisma.commissionPayment.create({
    data: {
      saleId,
      agentId: sale.agentId,
      companyId: user.companyId,
      paymentDate: data.date,
      ...paymentDbFields(payment),
      paymentMethod: data.paymentMethod,
      notes: data.notes || null,
    },
  });

  revalidatePath("/satislar");
  if (sale.contractId) revalidatePath(`/sozlesmeler/${sale.contractId}`);
  // Keep the agent's "Satışlar ve Komisyonlar" table (Acente Kartı) fresh.
  revalidatePath(`/tanimlar/emlakcilar/${sale.agentId}`);

  await createAuditLog({
    companyId: user.companyId,
    userId: user.id,
    userEmail: user.email,
    userRole: user.role,
    action: "COMMISSION_PAID",
    entityType: "COMMISSION",
    entityId: created.id,
    entityName: saleAuditLabel(sale),
    newValues: withEurNote(toAuditJsonWithCurrency(created, contractCurrency), payment),
  });

  await sendWhatsAppNotification(
    user.companyId,
    "KOMISYON_ODENDI",
    komisyonOdendi({
      agent: sale.agent?.name ?? "-",
      amount: payment.contractAmount,
      currency: contractCurrency,
      amountEur: payment.amountEur,
      unit: sale.apartment.unitNo,
      customer: saleBuyerDisplayName(sale),
      date: data.date,
    })
  );

  return { success: true as const };
}

// Komisyon ödemesini düzenleme/silme — tahsilat düzenleme/silme ile BİREBİR aynı
// kurallar: requirePermission("payment.write"), firma izolasyonu (satış + ödemenin
// o satışa ait olması), iptal edilmiş sözleşme kilidi, kalıcı silme, denetim
// kaydı (UPDATE / DELETE). Satış kanalı kontrolü yok (kanal sonradan değişse de
// eski kayıt düzeltilebilir/temizlenebilir). Ödemenin acentesi (agentId)
// değişmez; satışın Komisyon tutarı / commissionSource'a dokunulmaz.
async function getOwnedCommissionPayment(saleId: string, paymentId: string, companyId: string) {
  const sale = await getOwnedSale(saleId, companyId);
  if (!sale) return null;
  const payment = await prisma.commissionPayment.findUnique({ where: { id: paymentId } });
  if (!payment || payment.saleId !== saleId) return null;
  return { sale, payment };
}

function revalidateCommissionViews(sale: { contractId: string | null }, agentId: string) {
  revalidatePath("/satislar");
  if (sale.contractId) revalidatePath(`/sozlesmeler/${sale.contractId}`);
  revalidatePath(`/tanimlar/emlakcilar/${agentId}`);
}

export async function updateCommissionPayment(
  saleId: string,
  paymentId: string,
  input: CommissionPaymentFormValues
) {
  try {
    const user = await requirePermission("payment.write");
    const owned = await getOwnedCommissionPayment(saleId, paymentId, user.companyId);
    if (!owned) return { error: "Komisyon ödemesi bulunamadı." };
    const { sale, payment: existing } = owned;
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };

    const parsed = commissionPaymentSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;
    const contractCurrency = sale.contract?.currency ?? "EUR";
    await assertPaymentCurrencyAllowed(user.companyId, data.originalCurrency, [
      contractCurrency,
      existing.originalCurrency,
    ]);
    const payment = await resolvePaymentForWrite(data, contractCurrency, undefined, lockedRate(sale));

    const updated = await prisma.commissionPayment.update({
      where: { id: paymentId },
      data: {
        paymentDate: data.date,
        ...paymentDbFields(payment),
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
      },
    });

    revalidateCommissionViews(sale, existing.agentId);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "COMMISSION",
      entityId: paymentId,
      entityName: saleAuditLabel(sale),
      oldValues: toAuditJsonWithCurrency(existing, contractCurrency),
      newValues: withEurNote(toAuditJsonWithCurrency(updated, contractCurrency), payment),
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:updateCommissionPayment") };
  }
}

export async function deleteCommissionPayment(saleId: string, paymentId: string) {
  try {
    const user = await requirePermission("payment.write");
    const owned = await getOwnedCommissionPayment(saleId, paymentId, user.companyId);
    if (!owned) return { error: "Komisyon ödemesi bulunamadı." };
    const { sale, payment: existing } = owned;
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };

    await prisma.commissionPayment.delete({ where: { id: paymentId } });

    revalidateCommissionViews(sale, existing.agentId);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "DELETE",
      entityType: "COMMISSION",
      entityId: paymentId,
      entityName: saleAuditLabel(sale),
      oldValues: toAuditJsonWithCurrency(existing, sale.contract?.currency ?? "EUR"),
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:deleteCommissionPayment") };
  }
}

// ── Satış Kartı: Masraf kalemleri (repeatable) ───────────────────────────────

export async function addSaleExpenseItem(saleId: string, input: SaleExpenseItemValues) {
  try {
    const user = await requirePermission("expense.write");
    const sale = await getOwnedSale(saleId, user.companyId);
    if (!sale) return { error: "Satış bulunamadı." };
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };

    const parsed = saleExpenseItemSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const d = parsed.data;

    // The masraf kalemi must be a known catalog value for THIS company (dropdown
    // feeds the company's active ones).
    const catalog = await prisma.expenseItemType.findUnique({
      where: { companyId_name: { companyId: user.companyId, name: d.expenseItem } },
    });
    if (!catalog) {
      return { error: "Geçersiz masraf kalemi." };
    }

    const last = await prisma.saleExpenseItem.findFirst({
      where: { saleId },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });

    const created = await prisma.saleExpenseItem.create({
      data: {
        saleId,
        expenseItem: d.expenseItem,
        payer: d.payer,
        amount: d.amountEur,
        sortOrder: (last?.sortOrder ?? -1) + 1,
      },
    });

    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "SALE",
      entityId: saleId,
      entityName: saleAuditLabel(sale),
      metadata: { field: "expenseItemAdded", expenseItemId: created.id },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:addSaleExpenseItem") };
  }
}

export async function deleteSaleExpenseItem(id: string) {
  try {
    const user = await requirePermission("expense.write");
    const existing = await prisma.saleExpenseItem.findUnique({
      where: { id },
      include: {
        sale: {
          select: {
            companyId: true,
            id: true,
            contract: { select: { cancelledAt: true } },
          },
        },
      },
    });
    // sale is now an optional relation (a masraf line can be an "Ortak"
    // contract-level line with no saleId). This per-sale delete action only
    // handles daire-tagged lines; contract-level lines are F3's concern.
    if (!existing || existing.sale?.companyId !== user.companyId) {
      return { error: "Masraf kalemi bulunamadı." };
    }
    if (isContractCancelled(existing.sale.contract)) {
      return { error: CONTRACT_CANCELLED_ERROR };
    }

    await prisma.saleExpenseItem.delete({ where: { id } });
    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "SALE",
      entityId: existing.saleId,
      metadata: { field: "expenseItemRemoved", expenseItemId: id },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:deleteSaleExpenseItem") };
  }
}

// ── Satış Kartı: sale-specific Daire özellikleri checklist ───────────────────

export async function updateSaleApartmentFeatures(
  saleId: string,
  input: SaleApartmentFeaturesValues
) {
  try {
    const user = await requirePermission("contract.buyersFeatures.edit");
    const sale = await getOwnedSale(saleId, user.companyId);
    if (!sale) return { error: "Satış bulunamadı." };
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };

    const parsed = saleApartmentFeaturesSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    await prisma.sale.update({
      where: { id: saleId },
      data: { apartmentFeatures: parsed.data.features },
    });

    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "SALE",
      entityId: saleId,
      entityName: saleAuditLabel(sale),
      metadata: { field: "apartmentFeatures" },
    });

    return { success: true as const };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:updateSaleApartmentFeatures") };
  }
}

// Slugify a unit number for a filename (keep letters/digits, collapse the rest).
function slugifyUnit(unitNo: string): string {
  const slug = unitNo
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "daire";
}

// Phase 2: fills the company's active contract template with this sale's data,
// stores the result in R2, records a GeneratedContract row + audit log, and
// returns the .docx bytes (base64) for a direct browser download. Regenerating
// is allowed (the dialog warns first) — each call appends a new history row.
// `language` = the Sözleşme dili picked in the dialog (asked every time, never
// stored on the Contract); it selects WHICH active TEKLI template is filled.
export async function generateContract(saleId: string, language: ContractLanguage) {
  try {
    const user = await requirePermission("contract.word.generate");

    const lang = parseContractLanguage(language);
    if (!lang) {
      return { error: "Sözleşme dili seçilmedi." };
    }

    const sale = await prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        company: {
          select: {
            name: true,
            address: true,
            contactPhones: true,
            contactEmails: true,
            bankAccounts: {
              select: {
                currency: true,
                bankNameBranch: true,
                bankName: true,
                branchName: true,
                accountName: true,
                bankAddress: true,
                iban: true,
                swift: true,
              },
              orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
            },
          },
        },
        project: true,
        apartment: true,
        agent: true,
        companyAuthority: { select: { name: true } },
        installments: { orderBy: { installmentNo: "asc" } },
        expenseItems: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
        // v2/Faz 2: the {#alicilar} loop + singular joined name read the contract's
        // uniform buyer list (Contract.customers), not the removed SaleCustomer.
        contract: {
          select: {
            cancelledAt: true,
            // Word para etiketleri sözleşme biriminde ({para_birimi}).
            currency: true,
            customers: {
              orderBy: { sortOrder: "asc" },
              select: {
                customerId: true,
                sortOrder: true,
                ownershipPercent: true,
                // Full detail: singular alici_* tags come from the first buyer (v2).
                customer: {
                  select: {
                    name: true,
                    nationality: true,
                    passportNo: true,
                    motherName: true,
                    fatherName: true,
                    address: true,
                    phone: true,
                    email: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!sale || sale.companyId !== user.companyId) {
      return { error: "Satış bulunamadı." };
    }
    if (isContractCancelled(sale.contract)) return { error: CONTRACT_CANCELLED_ERROR };
    // v2: the buyer list must be populated (Faz 1 wraps every sale in a contract).
    // If it's somehow empty we stop rather than silently fall back to the primary.
    if (!sale.contract || sale.contract.customers.length === 0) {
      return { error: "Sözleşmenin alıcı listesi boş — sözleşme oluşturulamadı." };
    }

    // type: "TEKLI" is REQUIRED here — a company may also have an active TOPLU
    // (multi-apartment) template, which must never be picked up by the single-sale
    // flow. language: only the chosen language's slot (one active per type+dil).
    const template = await prisma.contractTemplate.findFirst({
      where: { companyId: user.companyId, type: "TEKLI", language: lang, isActive: true },
      orderBy: { uploadedAt: "desc" },
    });
    if (!template) {
      return {
        error: `${CONTRACT_LANGUAGE_LABELS[lang]} aktif sözleşme şablonu bulunamadı. Firma Kartından bu dil için bir tekli sözleşme şablonu yükleyin.`,
      };
    }

    let templateBytes: Uint8Array;
    try {
      templateBytes = await getFileBytes(template.fileKey);
    } catch {
      return { error: "Sözleşme şablonu dosyası okunamadı." };
    }

    // Rusça + İngilizce katalog adları (her üretimde ikisi de doldurulur).
    const catalogNames = await getCatalogNameMaps(user.companyId);

    // Floor plan: fetch + size the apartment's image plan (PDF/missing → skipped
    // with a non-blocking warning; generation always continues).
    const { images: planImages, warnings: planWarnings } = await buildFloorPlanImages([
      { id: sale.apartment.id, planKey: sale.apartment.planKey },
    ]);
    const imagePlanIds = new Set(Object.keys(planImages));

    let filled: Uint8Array;
    try {
      const data = buildContractTemplateData(
        sale,
        catalogNames,
        imagePlanIds
      );
      filled = fillContractTemplate(templateBytes, data, planImages);
    } catch (e) {
      return {
        error:
          e instanceof UserError
            ? e.message
            : "Şablon doldurulurken bir hata oluştu. Şablondaki etiketlerin doğru yazıldığından emin olun.",
      };
    }

    const upload = await uploadFile({
      bytes: filled,
      keyPrefix: `companies/${user.companyId}/generated-contracts/${saleId}`,
      constraints: { maxBytes: MAX_DOCX_SIZE_BYTES, allowedTypes: DOCX_ONLY_TYPES },
    });
    if (!upload.ok) {
      return { error: upload.error };
    }

    const stamp = new Date()
      .toISOString()
      .slice(0, 16)
      .replace(/[-:T]/g, "")
      .replace(/(\d{8})(\d{4})/, "$1-$2");
    const fileName = `sozlesme-${slugifyUnit(sale.apartment.unitNo)}-${stamp}-${CONTRACT_LANGUAGE_FILE_SUFFIX[lang]}.docx`;

    const generated = await prisma.generatedContract.create({
      data: {
        saleId,
        // Tag with the Sözleşme so the Sözleşme Kartı can list its history by
        // contractId (the sale always has one going forward; null on legacy rows).
        contractId: sale.contractId,
        templateId: template.id,
        fileKey: upload.key,
        fileName,
        generatedByName: user.name,
        language: lang,
      },
    });

    // NOTE: intentionally NO revalidatePath here. Calling it inside this action
    // makes Next auto-refetch the Sözleşme Kartı RSC payload the moment the action
    // resolves — which on mobile races with (and interrupts) the .docx download the
    // client kicks off next, producing a "This page couldn't load" flash. The
    // client re-renders the "Sözleşme Geçmişi" via a DELAYED router.refresh() AFTER
    // the download has initiated instead (see generate-contract-button.tsx). The
    // page is force-dynamic, so that refresh gets fresh data without revalidation.

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "CONTRACT_GENERATED",
      entityType: "GENERATED_CONTRACT",
      entityId: generated.id,
      entityName: saleAuditLabel(sale),
      metadata: {
        saleId,
        templateId: template.id,
        fileKey: upload.key,
        fileName,
        language: lang,
      },
    });

    return {
      success: true as const,
      fileName,
      fileBase64: Buffer.from(filled).toString("base64"),
      warnings: planWarnings,
    };
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/[id]/actions:generateContract") };
  }
}
