"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import { getTcmbEurRate } from "@/lib/tcmb";
import { createAuditLog, toAuditJson } from "@/lib/audit-log";
import { sendWhatsAppNotification } from "@/lib/whatsapp-notify";
import { tahsilatEklendi, komisyonOdendi } from "@/lib/notification-templates";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import {
  collectionSchema,
  extraWorksCollectionSchema,
  commissionPaymentSchema,
  type CollectionFormValues,
  type ExtraWorksCollectionFormValues,
  type CommissionPaymentFormValues,
} from "./schema";

async function getOwnedSale(saleId: string, companyId: string) {
  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    include: {
      customer: { select: { name: true } },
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

function saleAuditLabel(sale: { customer: { name: string }; apartment: { unitNo: string } }) {
  return `${sale.customer.name} - ${sale.apartment.unitNo}`;
}

function serializeCollection(collection: {
  id: string;
  saleId: string;
  collectionDate: Date;
  amountEur: unknown;
  originalAmount: unknown;
  originalCurrency: string;
  exchangeRateType: string;
  exchangeRate: unknown;
  paymentMethod: string;
  notes: string | null;
}) {
  return {
    id: collection.id,
    saleId: collection.saleId,
    collectionDate: collection.collectionDate,
    amountEur: Number(collection.amountEur),
    originalAmount: Number(collection.originalAmount),
    originalCurrency: collection.originalCurrency,
    exchangeRateType: collection.exchangeRateType,
    exchangeRate:
      collection.exchangeRate === null ? null : Number(collection.exchangeRate),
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

export async function previewTcmbRate(date: Date, currencyCode: string) {
  try {
    const rate = await getTcmbEurRate(date, currencyCode);
    return { success: true as const, rate };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Kur alınamadı." };
  }
}

export async function createCollection(
  saleId: string,
  input: CollectionFormValues
) {
  try {
    const user = await requireFinans();
    const sale = await getOwnedSale(saleId, user.companyId);
    if (!sale) return { error: "Satış bulunamadı." };

    const parsed = collectionSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;

    let exchangeRate: number;
    if (data.originalCurrency === "EUR") {
      exchangeRate = 1;
    } else if (data.exchangeRateType === "MERKEZ_BANKASI") {
      exchangeRate = await getTcmbEurRate(data.collectionDate, data.originalCurrency);
    } else {
      exchangeRate = data.exchangeRate!;
    }
    const amountEur = data.originalAmount * exchangeRate;

    const created = await prisma.collection.create({
      data: {
        saleId,
        collectionDate: data.collectionDate,
        amountEur,
        originalAmount: data.originalAmount,
        originalCurrency: data.originalCurrency,
        exchangeRateType: data.exchangeRateType,
        exchangeRate,
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
      },
    });

    revalidatePath(`/satislar/${saleId}`);
    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "COLLECTION_ADDED",
      entityType: "COLLECTION",
      entityId: created.id,
      entityName: saleAuditLabel(sale),
      newValues: toAuditJson(created),
    });

    await sendWhatsAppNotification(
      user.companyId,
      "TAHSILAT_EKLENDI",
      tahsilatEklendi({
        project: sale.project.name,
        unit: sale.apartment.unitNo,
        customer: sale.customer.name,
        amountEur,
        method: PAYMENT_METHOD_LABELS[data.paymentMethod] ?? data.paymentMethod,
        date: data.collectionDate,
      })
    );

    return { success: true as const, collection: serializeCollection(created) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function updateCollection(
  saleId: string,
  collectionId: string,
  input: CollectionFormValues
) {
  try {
    const user = await requireFinans();
    const owned = await getOwnedCollection(saleId, collectionId, user.companyId);
    if (!owned) return { error: "Tahsilat bulunamadı." };
    const { sale, collection: existing } = owned;

    const parsed = collectionSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;

    let exchangeRate: number;
    if (data.originalCurrency === "EUR") {
      exchangeRate = 1;
    } else if (data.exchangeRateType === "MERKEZ_BANKASI") {
      exchangeRate = await getTcmbEurRate(data.collectionDate, data.originalCurrency);
    } else {
      exchangeRate = data.exchangeRate!;
    }
    const amountEur = data.originalAmount * exchangeRate;

    const updated = await prisma.collection.update({
      where: { id: collectionId },
      data: {
        collectionDate: data.collectionDate,
        amountEur,
        originalAmount: data.originalAmount,
        originalCurrency: data.originalCurrency,
        exchangeRateType: data.exchangeRateType,
        exchangeRate,
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
      },
    });

    revalidatePath(`/satislar/${saleId}`);
    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "UPDATE",
      entityType: "COLLECTION",
      entityId: collectionId,
      entityName: saleAuditLabel(sale),
      oldValues: toAuditJson(existing),
      newValues: toAuditJson(updated),
    });

    return { success: true as const, collection: serializeCollection(updated) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function deleteCollection(saleId: string, collectionId: string) {
  try {
    const user = await requireFinans();
    const owned = await getOwnedCollection(saleId, collectionId, user.companyId);
    if (!owned) return { error: "Tahsilat bulunamadı." };
    const { sale, collection: existing } = owned;

    await prisma.collection.delete({ where: { id: collectionId } });

    revalidatePath(`/satislar/${saleId}`);
    revalidatePath("/satislar");

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "DELETE",
      entityType: "COLLECTION",
      entityId: collectionId,
      entityName: saleAuditLabel(sale),
      oldValues: toAuditJson(existing),
    });

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function createExtraWorksCollection(
  saleId: string,
  input: ExtraWorksCollectionFormValues
) {
  try {
    const user = await requireFinans();
    const sale = await getOwnedSale(saleId, user.companyId);
    if (!sale) return { error: "Satış bulunamadı." };

    const parsed = extraWorksCollectionSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;

    const created = await prisma.extraWorksCollection.create({
      data: {
        saleId,
        collectionDate: data.collectionDate,
        amountEur: data.amountEur,
        originalAmount: data.originalAmount,
        originalCurrency: data.originalCurrency,
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
      },
    });

    revalidatePath(`/satislar/${saleId}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "CREATE",
      entityType: "EXTRA_WORKS",
      entityId: created.id,
      entityName: saleAuditLabel(sale),
      newValues: toAuditJson(created),
    });

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function createCommissionPayment(
  saleId: string,
  input: CommissionPaymentFormValues
) {
  try {
    const user = await requireFinans();
    const sale = await getOwnedSale(saleId, user.companyId);
    if (!sale) return { error: "Satış bulunamadı." };
    if (!sale.agentId) return { error: "Bu satışa bağlı bir emlakçı yok." };

    const parsed = commissionPaymentSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }
    const data = parsed.data;

    const created = await prisma.commissionPayment.create({
      data: {
        saleId,
        agentId: sale.agentId,
        paymentDate: data.paymentDate,
        amountEur: data.amountEur,
        paymentMethod: data.paymentMethod,
        notes: data.notes || null,
      },
    });

    revalidatePath(`/satislar/${saleId}`);

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "COMMISSION_PAID",
      entityType: "COMMISSION",
      entityId: created.id,
      entityName: saleAuditLabel(sale),
      newValues: toAuditJson(created),
    });

    await sendWhatsAppNotification(
      user.companyId,
      "KOMISYON_ODENDI",
      komisyonOdendi({
        agent: sale.agent?.name ?? "-",
        amountEur: data.amountEur,
        unit: sale.apartment.unitNo,
        customer: sale.customer.name,
        date: data.paymentDate,
      })
    );

    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
