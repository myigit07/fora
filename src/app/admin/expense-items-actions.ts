"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isValidAdminSecret } from "@/lib/admin-secret";
import { createAuditLog } from "@/lib/audit-log";
import type { AdminActionState } from "./actions";

// Configurable expense-item catalog (see ExpenseItemType in prisma/schema.prisma).
// Managed from the /admin panel. Items are GLOBAL (not company-scoped) and are
// never deleted — only deactivated — to preserve historical data integrity.

const createSchema = z.object({
  name: z.string().trim().min(2, "Kalem adı en az 2 karakter olmalıdır."),
});

export async function createExpenseItemTypeAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!isValidAdminSecret(formData.get("secret") as string | null)) {
    return { error: "Yetkisiz erişim." };
  }

  const parsed = createSchema.safeParse({ name: formData.get("name") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  const existing = await prisma.expenseItemType.findUnique({
    where: { name: parsed.data.name },
  });
  if (existing) {
    return { error: "Bu isimde bir masraf kalemi zaten var." };
  }

  // New items go to the end of the list.
  const last = await prisma.expenseItemType.findFirst({
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });
  const created = await prisma.expenseItemType.create({
    data: { name: parsed.data.name, sortOrder: (last?.sortOrder ?? -1) + 1 },
  });

  await createAuditLog({
    action: "CREATE",
    entityType: "EXPENSE_ITEM",
    entityId: created.id,
    entityName: created.name,
    newValues: { name: created.name, sortOrder: created.sortOrder },
    metadata: { source: "admin_panel" },
  });

  return { success: true };
}

const toggleSchema = z.object({
  id: z.string().min(1, "Kalem bulunamadı."),
  isActive: z.enum(["true", "false"]).transform((v) => v === "true"),
});

export async function toggleExpenseItemTypeAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!isValidAdminSecret(formData.get("secret") as string | null)) {
    return { error: "Yetkisiz erişim." };
  }

  const parsed = toggleSchema.safeParse({
    id: formData.get("id"),
    isActive: formData.get("isActive"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  const existing = await prisma.expenseItemType.findUnique({
    where: { id: parsed.data.id },
  });
  if (!existing) {
    return { error: "Kalem bulunamadı." };
  }

  const updated = await prisma.expenseItemType.update({
    where: { id: parsed.data.id },
    data: { isActive: parsed.data.isActive },
  });

  await createAuditLog({
    action: "UPDATE",
    entityType: "EXPENSE_ITEM",
    entityId: updated.id,
    entityName: updated.name,
    oldValues: { isActive: existing.isActive },
    newValues: { isActive: updated.isActive },
    metadata: { source: "admin_panel" },
  });

  return { success: true };
}

const reorderSchema = z.object({
  id: z.string().min(1, "Kalem bulunamadı."),
  direction: z.enum(["up", "down"]),
});

export async function reorderExpenseItemTypeAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!isValidAdminSecret(formData.get("secret") as string | null)) {
    return { error: "Yetkisiz erişim." };
  }

  const parsed = reorderSchema.safeParse({
    id: formData.get("id"),
    direction: formData.get("direction"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  // Reorder across the full ordered list (active + inactive) by swapping the
  // sortOrder of the target with its immediate neighbor in the given direction.
  const items = await prisma.expenseItemType.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, sortOrder: true },
  });
  const index = items.findIndex((it) => it.id === parsed.data.id);
  if (index === -1) {
    return { error: "Kalem bulunamadı." };
  }

  const neighborIndex = parsed.data.direction === "up" ? index - 1 : index + 1;
  if (neighborIndex < 0 || neighborIndex >= items.length) {
    // Already at the edge — nothing to do, treat as success (idempotent).
    return { success: true };
  }

  const current = items[index];
  const neighbor = items[neighborIndex];

  await prisma.$transaction([
    prisma.expenseItemType.update({
      where: { id: current.id },
      data: { sortOrder: neighbor.sortOrder },
    }),
    prisma.expenseItemType.update({
      where: { id: neighbor.id },
      data: { sortOrder: current.sortOrder },
    }),
  ]);

  return { success: true };
}
