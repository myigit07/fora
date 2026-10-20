import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasAdminSession } from "@/lib/admin-session";
import { createAuditLog } from "@/lib/audit-log";
import type { AdminActionState } from "./actions";

// Shared logic for the /admin "managed catalog" lists — ExpenseItemType,
// ApartmentTypeOption, FacadeOption and CurrencyOption share an identical shape
// (id, companyId, name, isActive, sortOrder) and identical add / deactivate /
// reorder behaviour. This module holds that behaviour once; the per-model
// `"use server"` files (expense-items-actions.ts, ...) are thin wrappers so the
// logic is never forked. Not a `"use server"` module itself — it is called by
// those wrappers.
//
// Step 1b: catalogs are now COMPANY-SCOPED. Every operation carries a companyId
// (a hidden field on the admin company-detail forms), the uniqueness check uses
// the composite [companyId, name] unique, and every read/write is filtered by
// companyId so one company can never see or mutate another's catalog.

// The catalog models are addressed by their Prisma client key.
export type ManagedListModelKey =
  | "expenseItemType"
  | "apartmentTypeOption"
  | "facadeOption"
  | "currencyOption"
  | "apartmentFeatureOption"
  | "siteFeatureOption"
  | "storeFeatureOption";

// audit entityType, typed straight off createAuditLog so a new catalog can't
// pass an entity type the audit log doesn't know about.
type AuditEntityTypeArg = Parameters<typeof createAuditLog>[0]["entityType"];

export type ManagedListConfig = {
  // Turkish noun used in validation/error messages, e.g. "masraf kalemi".
  noun: string;
  auditEntityType: AuditEntityTypeArg;
  // Opt-in: this catalog's model carries the optional translated-name columns
  // `nameRu` + `nameEn` (the three feature catalogs: Daire / Site / Dükkan
  // Özellikleri → contract {*_ru} / {*_en} tags). When true, create accepts
  // `nameRu` / `nameEn` form fields and updateManagedListItemLocalizedName may
  // edit them. All other catalogs leave this unset and behave exactly as before
  // (name-only).
  supportsNameRu?: boolean;
};

// Translated display-name columns a catalog row may carry (see supportsNameRu).
export type LocalizedNameField = "nameRu" | "nameEn";
const LOCALIZED_NAME_LABEL: Record<LocalizedNameField, string> = {
  nameRu: "Rusça",
  nameEn: "İngilizce",
};

type ManagedListRecord = {
  id: string;
  companyId: string;
  name: string;
  nameRu?: string | null;
  nameEn?: string | null;
  isActive: boolean;
  sortOrder: number;
};

// Minimal structural view of a Prisma model delegate. All four catalog
// delegates satisfy this; the single localized cast keeps the rest fully typed.
interface ManagedListModel {
  findUnique(args: {
    where: { companyId_name: { companyId: string; name: string } };
  }): Promise<ManagedListRecord | null>;
  findFirst(args: {
    where: { id?: string; companyId: string };
    orderBy?: { sortOrder: "desc" };
    select?: { sortOrder: true };
  }): Promise<{ sortOrder: number } | ManagedListRecord | null>;
  create(args: {
    data: {
      companyId: string;
      name: string;
      sortOrder: number;
      nameRu?: string | null;
      nameEn?: string | null;
    };
  }): Promise<ManagedListRecord>;
  update(args: {
    where: { id: string };
    data: {
      isActive?: boolean;
      sortOrder?: number;
      nameRu?: string | null;
      nameEn?: string | null;
    };
  }): Promise<ManagedListRecord>;
  findMany(args: {
    where: { companyId: string };
    orderBy: Array<{ sortOrder: "asc" } | { name: "asc" }>;
    select: { id: true; sortOrder: true; name: true };
  }): Promise<Array<{ id: string; sortOrder: number; name: string }>>;
}

function getModel(key: ManagedListModelKey): ManagedListModel {
  return prisma[key] as unknown as ManagedListModel;
}

// Every managed-list form carries the target companyId (auth is the admin
// session cookie, checked via hasAdminSession above).
const companyIdSchema = z.string().min(1, "Şirket bulunamadı.");

// Optional translated name (only meaningful for catalogs with supportsNameRu).
// A blank/whitespace value stores NULL so "not set" stays distinct from "".
function parseLocalizedName(formData: FormData, field: LocalizedNameField): string | null {
  const raw = formData.get(field);
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 120) : null;
}

export async function createManagedListItem(
  key: ManagedListModelKey,
  config: ManagedListConfig,
  formData: FormData
): Promise<AdminActionState> {
  if (!(await hasAdminSession())) {
    return { error: "Yetkisiz erişim." };
  }

  const companyParsed = companyIdSchema.safeParse(formData.get("companyId"));
  if (!companyParsed.success) {
    return { error: "Şirket bulunamadı." };
  }
  const companyId = companyParsed.data;

  const schema = z.object({
    name: z
      .string()
      .trim()
      .min(2, `${config.noun} adı en az 2 karakter olmalıdır.`),
  });
  const parsed = schema.safeParse({ name: formData.get("name") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) {
    return { error: "Şirket bulunamadı." };
  }

  const model = getModel(key);
  const existing = await model.findUnique({
    where: { companyId_name: { companyId, name: parsed.data.name } },
  });
  if (existing) {
    return { error: `Bu isimde bir ${config.noun} zaten var.` };
  }

  // New items go to the end of this company's list.
  const last = (await model.findFirst({
    where: { companyId },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  })) as { sortOrder: number } | null;
  const nameRu = config.supportsNameRu ? parseLocalizedName(formData, "nameRu") : null;
  const nameEn = config.supportsNameRu ? parseLocalizedName(formData, "nameEn") : null;
  const created = await model.create({
    data: {
      companyId,
      name: parsed.data.name,
      sortOrder: (last?.sortOrder ?? -1) + 1,
      ...(config.supportsNameRu ? { nameRu, nameEn } : {}),
    },
  });

  await createAuditLog({
    companyId,
    action: "CREATE",
    entityType: config.auditEntityType,
    entityId: created.id,
    entityName: created.name,
    newValues: {
      name: created.name,
      sortOrder: created.sortOrder,
      ...(config.supportsNameRu ? { nameRu, nameEn } : {}),
    },
    metadata: { source: "admin_panel" },
  });

  return { success: true };
}

export async function toggleManagedListItem(
  key: ManagedListModelKey,
  config: ManagedListConfig,
  formData: FormData
): Promise<AdminActionState> {
  if (!(await hasAdminSession())) {
    return { error: "Yetkisiz erişim." };
  }

  const companyParsed = companyIdSchema.safeParse(formData.get("companyId"));
  if (!companyParsed.success) {
    return { error: "Şirket bulunamadı." };
  }
  const companyId = companyParsed.data;

  const schema = z.object({
    id: z.string().min(1, "Kayıt bulunamadı."),
    isActive: z.enum(["true", "false"]).transform((v) => v === "true"),
  });
  const parsed = schema.safeParse({
    id: formData.get("id"),
    isActive: formData.get("isActive"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  const model = getModel(key);
  // Scope the lookup by companyId so an admin viewing company A can never flip a
  // row belonging to company B.
  const existing = (await model.findFirst({
    where: { id: parsed.data.id, companyId },
  })) as ManagedListRecord | null;
  if (!existing) {
    return { error: "Kayıt bulunamadı." };
  }

  const updated = await model.update({
    where: { id: parsed.data.id },
    data: { isActive: parsed.data.isActive },
  });

  await createAuditLog({
    companyId,
    action: "UPDATE",
    entityType: config.auditEntityType,
    entityId: updated.id,
    entityName: updated.name,
    oldValues: { isActive: existing.isActive },
    newValues: { isActive: updated.isActive },
    metadata: { source: "admin_panel" },
  });

  return { success: true };
}

export async function reorderManagedListItem(
  key: ManagedListModelKey,
  config: ManagedListConfig,
  formData: FormData
): Promise<AdminActionState> {
  if (!(await hasAdminSession())) {
    return { error: "Yetkisiz erişim." };
  }

  const companyParsed = companyIdSchema.safeParse(formData.get("companyId"));
  if (!companyParsed.success) {
    return { error: "Şirket bulunamadı." };
  }
  const companyId = companyParsed.data;

  const schema = z.object({
    id: z.string().min(1, "Kayıt bulunamadı."),
    direction: z.enum(["up", "down"]),
  });
  const parsed = schema.safeParse({
    id: formData.get("id"),
    direction: formData.get("direction"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  // Reorder across this company's full ordered list (active + inactive) by
  // swapping the sortOrder of the target with its immediate neighbour.
  const model = getModel(key);
  const items = await model.findMany({
    where: { companyId },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, sortOrder: true, name: true },
  });
  const index = items.findIndex((it) => it.id === parsed.data.id);
  if (index === -1) {
    return { error: "Kayıt bulunamadı." };
  }

  const neighborIndex = parsed.data.direction === "up" ? index - 1 : index + 1;
  if (neighborIndex < 0 || neighborIndex >= items.length) {
    // Already at the edge — nothing to do, treat as success (idempotent).
    return { success: true };
  }

  const current = items[index];
  const neighbor = items[neighborIndex];

  await prisma.$transaction(async (tx) => {
    const m = tx[key] as unknown as ManagedListModel;
    await m.update({ where: { id: current.id }, data: { sortOrder: neighbor.sortOrder } });
    await m.update({ where: { id: neighbor.id }, data: { sortOrder: current.sortOrder } });
  });

  await createAuditLog({
    companyId,
    action: "UPDATE",
    entityType: config.auditEntityType,
    entityId: current.id,
    entityName: current.name,
    oldValues: { sortOrder: current.sortOrder },
    newValues: { sortOrder: neighbor.sortOrder },
    metadata: { source: "admin_panel", reorder: parsed.data.direction },
  });

  return { success: true };
}

// Edits an optional translated name (Rusça / İngilizce) of an existing row. Only
// used by catalogs with supportsNameRu (the three feature catalogs) so existing
// rows — including the seeded defaults — can be given a translation without
// re-creating them. A blank value clears it back to NULL.
export async function updateManagedListItemLocalizedName(
  key: ManagedListModelKey,
  config: ManagedListConfig,
  field: LocalizedNameField,
  formData: FormData
): Promise<AdminActionState> {
  if (!(await hasAdminSession())) {
    return { error: "Yetkisiz erişim." };
  }
  if (!config.supportsNameRu) {
    return { error: `Bu liste ${LOCALIZED_NAME_LABEL[field]} adı desteklemiyor.` };
  }

  const companyParsed = companyIdSchema.safeParse(formData.get("companyId"));
  if (!companyParsed.success) {
    return { error: "Şirket bulunamadı." };
  }
  const companyId = companyParsed.data;

  const idParsed = z.string().min(1, "Kayıt bulunamadı.").safeParse(formData.get("id"));
  if (!idParsed.success) {
    return { error: "Kayıt bulunamadı." };
  }
  const value = parseLocalizedName(formData, field);

  const model = getModel(key);
  // Scope by companyId so an admin viewing company A can't edit company B's row.
  const existing = (await model.findFirst({
    where: { id: idParsed.data, companyId },
  })) as ManagedListRecord | null;
  if (!existing) {
    return { error: "Kayıt bulunamadı." };
  }

  const updated = await model.update({
    where: { id: idParsed.data },
    data: { [field]: value },
  });

  await createAuditLog({
    companyId,
    action: "UPDATE",
    entityType: config.auditEntityType,
    entityId: updated.id,
    entityName: updated.name,
    oldValues: { [field]: existing[field] ?? null },
    newValues: { [field]: value },
    metadata: { source: "admin_panel", field },
  });

  return { success: true };
}
