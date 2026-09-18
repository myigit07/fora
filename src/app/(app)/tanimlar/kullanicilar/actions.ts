"use server";

import { randomBytes, randomUUID } from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import { createAuditLog } from "@/lib/audit-log";
import { PASSIVE_USER_EMAIL_DOMAIN } from "@/lib/passive-user";
import {
  quickSalesManagerSchema,
  type QuickSalesManagerValues,
} from "./schema";

// NOT (Part C): Kullanıcı EKLEME / DÜZENLEME / rol / şifre yönetimi uygulama
// içinden tamamen kaldırıldı. Bu işlemler artık YALNIZCA ADMIN_SECRET korumalı
// /admin panelinde yapılır (createUser/updateUser buradan kaldırıldı; uygulama
// içi Kullanıcılar sayfası gizlendi). Bu dosyada SADECE satış formundaki
// "Yeni Satış Temsilcisi Ekle" hızlı kaydı kalır: giriş yapamayan pasif bir
// SATIS kullanıcısı oluşturur (yer tutucu e-posta + bilinemez rastgele şifre).
// Bu pasif kaydı gerçek bir hesaba dönüştürme /admin kullanıcı düzenlemesinden
// (ad + e-posta + yeni şifre) yapılır.
export async function createQuickSalesManager(input: QuickSalesManagerValues) {
  try {
    const user = await requireFinans();
    const parsed = quickSalesManagerSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const email = `sorumlu-${randomUUID()}@${PASSIVE_USER_EMAIL_DOMAIN}`;
    const passwordHash = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
    const created = await prisma.user.create({
      data: {
        companyId: user.companyId,
        name: parsed.data.name,
        email,
        role: "SATIS",
        isActive: true,
        passwordHash,
      },
    });

    await createAuditLog({
      companyId: user.companyId,
      userId: user.id,
      userEmail: user.email,
      userRole: user.role,
      action: "USER_CREATED",
      entityType: "USER",
      entityId: created.id,
      entityName: `${created.name} (hızlı kayıt — giriş yapamaz)`,
      newValues: { name: created.name, role: created.role, isActive: created.isActive },
    });

    return { success: true as const, user: { id: created.id, name: created.name } };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
