import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isValidAdminSecret } from "@/lib/admin-secret";
import { createAuditLog } from "@/lib/audit-log";
import type { AdminActionState } from "./actions";

// Shared logic for the /admin global "managed catalog" lists — ExpenseItemType
// and ApartmentTypeOption share an identical shape (id, name, isActive,
// sortOrder) and identical add / deactivate / reorder behaviour. This module
// holds that behaviour once; the per-model `"use server"` files
// (expense-items-actions.ts, apartment-types-actions.ts) are thin wrappers so
// the logic is never forked. Not a `"use server"` module itself — it is called
// by those wrappers.

// The catalog models are addressed by their Prisma client key.
export type ManagedListModelKey =
  | "expenseItemType"
  | "apartmentTypeOption"
  | "facadeOption"
  | "currencyOption";

// audit entityType, typed straight off createAuditLog so a new catalog can't
// pass an entity type the audit log doesn't know about.
type AuditEntityTypeArg = Parameters<typeof createAuditLog>[0]["entityType"];

export type ManagedListConfig = {
  // Turkish noun used in validation/error messages, e.g. "masraf kalemi".
  noun: string;
  auditEntityType: AuditEntityTypeArg;
};

type ManagedListRecord = {
  id: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
};

// Minimal structural view of a Prisma model delegate. Both catalog delegates
// satisfy this; the single localized cast keeps the rest fully typed.
interface ManagedListModel {
  findUnique(args: {
    where: { name: string } | { id: string };
  }): Promise<ManagedListRecord | null>;
  findFirst(args: {
    orderBy: { sortOrder: "desc" };
    select: { sortOrder: true };
  }): Promise<{ sortOrder: number } | null>;
  create(args: {
    data: { name: string; sortOrder: number };
  }): Promise<ManagedListRecord>;
  update(args: {
    where: { id: string };
    data: { isActive?: boolean; sortOrder?: number };
  }): Promise<ManagedListRecord>;
  findMany(args: {
    orderBy: Array<{ sortOrder: "asc" } | { name: "asc" }>;
    select: { id: true; sortOrder: true };
  }): Promise<Array<{ id: string; sortOrder: number }>>;
}

function getModel(key: ManagedListModelKey): ManagedListModel {
  return prisma[key] as unknown as ManagedListModel;
}

export async function createManagedListItem(
  key: ManagedListModelKey,
  config: ManagedListConfig,
  formData: FormData
): Promise<AdminActionState> {
  if (!isValidAdminSecret(formData.get("secret") as string | null)) {
    return { error: "Yetkisiz erişim." };
  }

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

  const model = getModel(key);
  const existing = await model.findUnique({ where: { name: parsed.data.name } });
  if (existing) {
    return { error: `Bu isimde bir ${config.noun} zaten var.` };
  }

  // New items go to the end of the list.
  const last = await model.findFirst({
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });
  const created = await model.create({
    data: { name: parsed.data.name, sortOrder: (last?.sortOrder ?? -1) + 1 },
  });

  await createAuditLog({
    action: "CREATE",
    entityType: config.auditEntityType,
    entityId: created.id,
    entityName: created.name,
    newValues: { name: created.name, sortOrder: created.sortOrder },
    metadata: { source: "admin_panel" },
  });

  return { success: true };
}

export async function toggleManagedListItem(
  key: ManagedListModelKey,
  config: ManagedListConfig,
  formData: FormData
): Promise<AdminActionState> {
  if (!isValidAdminSecret(formData.get("secret") as string | null)) {
    return { error: "Yetkisiz erişim." };
  }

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
  const existing = await model.findUnique({ where: { id: parsed.data.id } });
  if (!existing) {
    return { error: "Kayıt bulunamadı." };
  }

  const updated = await model.update({
    where: { id: parsed.data.id },
    data: { isActive: parsed.data.isActive },
  });

  await createAuditLog({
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
  _config: ManagedListConfig,
  formData: FormData
): Promise<AdminActionState> {
  if (!isValidAdminSecret(formData.get("secret") as string | null)) {
    return { error: "Yetkisiz erişim." };
  }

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

  // Reorder across the full ordered list (active + inactive) by swapping the
  // sortOrder of the target with its immediate neighbour in the given direction.
  const model = getModel(key);
  const items = await model.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, sortOrder: true },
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

  return { success: true };
}
