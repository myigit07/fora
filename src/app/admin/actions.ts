"use server";

import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { sendWhatsAppWelcomeMessage } from "@/lib/whatsapp-welcome";
import {
  hasAdminSession,
  startAdminSession,
  endAdminSession,
} from "@/lib/admin-session";
import { createAuditLog } from "@/lib/audit-log";
import { provisionCompanyCatalogs } from "@/lib/catalog-provisioning";
import { errorSummary, maskPhone } from "@/lib/log-safe";
import { whatsAppLinkError } from "@/lib/whatsapp-access";
import { BCRYPT_COST, passwordPolicyError } from "@/lib/password-policy";
import { getClientIp } from "@/lib/client-ip";
import { adminLoginLimits, blockingLimit, maskIp, recordFailure } from "@/lib/login-limits";
import { clearRateLimit } from "@/lib/rate-limit";

const ROLES = ["YONETICI", "FINANS", "SATIS"] as const;
const roleEnum = z.enum(ROLES);

export type AdminActionState = {
  error?: string;
  success?: boolean;
};

// --- Admin session (POST-based login instead of ?secret= in the URL) ---

export async function loginAdminAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  const ip = await getClientIp();
  const limits = adminLoginLimits(ip);
  // Gate before the secret check; a block is audited once per window.
  const blocked = blockingLimit(limits);
  if (blocked) {
    if (blocked.firstBlock) {
      await createAuditLog({
        action: "LOGIN",
        entityType: "ADMIN",
        entityName: "Admin paneli",
        metadata: { success: false, reason: "rate_limited", bucket: blocked.key.split(":")[0], ip: maskIp(ip) },
      });
    }
    return { error: blocked.message };
  }

  const ok = await startAdminSession(formData.get("secret") as string | null);
  await createAuditLog({
    action: "LOGIN",
    entityType: "ADMIN",
    entityName: "Admin paneli",
    metadata: ok
      ? { success: true, ip: maskIp(ip) }
      : { success: false, reason: "invalid_secret", ip: maskIp(ip) },
  });
  if (!ok) {
    recordFailure(limits);
    return { error: "Geçersiz anahtar." };
  }
  clearRateLimit(limits[0].key);
  redirect("/admin");
}

export async function logoutAdminAction(): Promise<void> {
  await endAdminSession();
  await createAuditLog({
    action: "LOGOUT",
    entityType: "ADMIN",
    entityName: "Admin paneli",
    metadata: { ip: maskIp(await getClientIp()) },
  });
  redirect("/admin/login");
}

const companySchema = z.object({
  name: z.string().min(2, "Şirket adı en az 2 karakter olmalıdır."),
});

export async function createCompanyAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!(await hasAdminSession())) {
    return { error: "Yetkisiz erişim." };
  }

  const parsed = companySchema.safeParse({ name: formData.get("name") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  // Create the company and provision its default config catalogs atomically so
  // a new company never lands with empty dropdowns (masraf/daire tipi/cephe/
  // para birimi).
  const company = await prisma.$transaction(async (tx) => {
    const created = await tx.company.create({ data: { name: parsed.data.name } });
    await provisionCompanyCatalogs(tx, created.id);
    return created;
  });

  await createAuditLog({
    companyId: company.id,
    action: "CREATE",
    entityType: "COMPANY",
    entityId: company.id,
    entityName: company.name,
    newValues: { name: company.name },
    metadata: { source: "admin_panel" },
  });

  return { success: true };
}

const updateCompanySchema = z.object({
  companyId: z.string().min(1, "Şirket bulunamadı."),
  name: z.string().min(2, "Şirket adı en az 2 karakter olmalıdır."),
});

export async function updateCompanyAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!(await hasAdminSession())) {
    return { error: "Yetkisiz erişim." };
  }

  const parsed = updateCompanySchema.safeParse({
    companyId: formData.get("companyId"),
    name: formData.get("name"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  const company = await prisma.company.findUnique({
    where: { id: parsed.data.companyId },
  });
  if (!company) {
    return { error: "Şirket bulunamadı." };
  }

  await prisma.company.update({
    where: { id: parsed.data.companyId },
    data: { name: parsed.data.name },
  });

  if (company.name !== parsed.data.name) {
    await createAuditLog({
      companyId: company.id,
      action: "UPDATE",
      entityType: "COMPANY",
      entityId: company.id,
      entityName: parsed.data.name,
      oldValues: { name: company.name },
      newValues: { name: parsed.data.name },
      metadata: { source: "admin_panel" },
    });
  }

  return { success: true };
}

const userSchema = z
  .object({
    companyId: z.string().min(1, "Şirket seçin."),
    name: z.string().min(2, "Ad soyad en az 2 karakter olmalıdır."),
    email: z.string().email("Geçerli bir e-posta adresi girin."),
    role: roleEnum,
    password: z.string(),
    passwordConfirm: z.string(),
  })
  .superRefine((data, ctx) => {
    const policy = passwordPolicyError(data.password, data);
    if (policy) ctx.addIssue({ code: "custom", message: policy, path: ["password"] });
  })
  .refine((data) => data.password === data.passwordConfirm, {
    message: "Şifreler eşleşmiyor.",
    path: ["passwordConfirm"],
  });

export async function createUserAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!(await hasAdminSession())) {
    return { error: "Yetkisiz erişim." };
  }

  const parsed = userSchema.safeParse({
    companyId: formData.get("companyId"),
    name: formData.get("name"),
    email: formData.get("email"),
    role: formData.get("role"),
    password: formData.get("password"),
    passwordConfirm: formData.get("passwordConfirm"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  const { companyId, name, email, role, password } = parsed.data;

  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) {
    return { error: "Şirket bulunamadı." };
  }

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    return { error: "Bu e-posta adresi zaten kullanılıyor." };
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  const created = await prisma.user.create({
    data: { companyId, name, email, passwordHash, role },
  });

  await createAuditLog({
    companyId,
    action: "USER_CREATED",
    entityType: "USER",
    entityId: created.id,
    entityName: `${created.name} (${created.email})`,
    // passwordHash is intentionally never included in audit log values.
    newValues: { name: created.name, email: created.email, role: created.role },
    metadata: { source: "admin_panel" },
  });

  return { success: true };
}

// Admin, uygulama içi (kaldırılan) Kullanıcılar sayfasının TÜM yeteneklerini burada
// karşılar: ad + e-posta düzenleme (pasif → gerçek hesap dönüştürme dahil), rol/aktiflik
// ve YENİ ŞİFRE atama (Part D). İki şifre alanı da boş bırakılırsa mevcut şifre KORUNUR;
// yalnız biri doluysa istek reddedilir. Mevcut şifre asla görüntülenmez/çözülmez —
// yalnızca üzerine yazılır (hash'lenerek).
const updateUserSchema = z
  .object({
    userId: z.string().min(1, "Kullanıcı bulunamadı."),
    name: z.string().min(2, "Ad soyad en az 2 karakter olmalıdır."),
    email: z.string().email("Geçerli bir e-posta adresi girin."),
    role: roleEnum,
    password: z.string().optional(),
    passwordConfirm: z.string().optional(),
  })
  .refine((data) => !data.password === !data.passwordConfirm, {
    message:
      "Yeni şifre ve tekrarı birlikte doldurulmalıdır (şifreyi değiştirmeyecekseniz ikisini de boş bırakın).",
    path: ["passwordConfirm"],
  })
  .superRefine((data, ctx) => {
    if (!data.password) return;
    const policy = passwordPolicyError(data.password, data);
    if (policy) ctx.addIssue({ code: "custom", message: policy, path: ["password"] });
  })
  .refine((data) => !data.password || data.password === data.passwordConfirm, {
    message: "Şifreler eşleşmiyor.",
    path: ["passwordConfirm"],
  });

export async function updateUserAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!(await hasAdminSession())) {
    return { error: "Yetkisiz erişim." };
  }

  const rawPassword = ((formData.get("password") as string) ?? "").trim();
  const rawPasswordConfirm = ((formData.get("passwordConfirm") as string) ?? "").trim();
  const parsed = updateUserSchema.safeParse({
    userId: formData.get("userId"),
    name: formData.get("name"),
    email: formData.get("email"),
    role: formData.get("role"),
    password: rawPassword || undefined,
    passwordConfirm: rawPasswordConfirm || undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  const isActive = formData.get("isActive") === "on";

  const user = await prisma.user.findUnique({ where: { id: parsed.data.userId } });
  if (!user) {
    return { error: "Kullanıcı bulunamadı." };
  }

  if (parsed.data.email !== user.email) {
    const emailTaken = await prisma.user.findUnique({
      where: { email: parsed.data.email },
    });
    if (emailTaken) {
      return { error: "Bu e-posta adresi zaten kullanılıyor." };
    }
  }

  const passwordChanged = !!parsed.data.password;
  const passwordHash = passwordChanged
    ? await bcrypt.hash(parsed.data.password!, BCRYPT_COST)
    : undefined;
  // A new password or a deactivation ends every existing session of the user on
  // every device (getCurrentUser compares the JWT's copy of sessionVersion) — so
  // a stolen cookie does not survive the reset, nor a later reactivation.
  const endSessions = passwordChanged || (user.isActive && !isActive);

  const updated = await prisma.user.update({
    where: { id: parsed.data.userId },
    data: {
      name: parsed.data.name,
      email: parsed.data.email,
      role: parsed.data.role,
      isActive,
      ...(passwordHash ? { passwordHash } : {}),
      ...(endSessions ? { sessionVersion: { increment: 1 } } : {}),
    },
  });

  const wasDeactivated = user.isActive && !updated.isActive;
  const entityName = `${updated.name} (${updated.email})`;

  await createAuditLog({
    companyId: updated.companyId,
    action: wasDeactivated ? "USER_DEACTIVATED" : "UPDATE",
    entityType: "USER",
    entityId: updated.id,
    entityName,
    // passwordHash is intentionally never included in audit log values.
    oldValues: { name: user.name, email: user.email, role: user.role, isActive: user.isActive },
    newValues: { name: updated.name, email: updated.email, role: updated.role, isActive: updated.isActive },
    metadata: { source: "admin_panel", ...(endSessions ? { sessionsEnded: true } : {}) },
  });

  if (passwordChanged) {
    await createAuditLog({
      companyId: updated.companyId,
      action: "PASSWORD_CHANGED",
      entityType: "USER",
      entityId: updated.id,
      entityName,
      metadata: { source: "admin_panel", sessionsEnded: true, ip: maskIp(await getClientIp()) },
    });
  }

  return { success: true };
}

// "Tüm oturumları sonlandır": ends every session of the user on every device
// (sessionVersion + 1). The user can log in again right away.
export async function endAllUserSessionsAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!(await hasAdminSession())) {
    return { error: "Yetkisiz erişim." };
  }
  const userId = formData.get("userId");
  if (typeof userId !== "string" || !userId) {
    return { error: "Kullanıcı bulunamadı." };
  }
  const updated = await prisma.user
    .update({
      where: { id: userId },
      data: { sessionVersion: { increment: 1 } },
      select: { id: true, name: true, email: true, companyId: true },
    })
    .catch(() => null);
  if (!updated) {
    return { error: "Kullanıcı bulunamadı." };
  }

  await createAuditLog({
    companyId: updated.companyId,
    action: "SESSIONS_REVOKED",
    entityType: "USER",
    entityId: updated.id,
    entityName: `${updated.name} (${updated.email})`,
    metadata: { source: "admin_panel", scope: "all_devices", ip: maskIp(await getClientIp()) },
  });

  return { success: true };
}

const phoneNumberSchema = z
  .string()
  .trim()
  .regex(/^\+\d{8,15}$/, "Telefon numarası +90xxxxxxxxx formatında olmalıdır.");

// A WhatsApp number always belongs to ONE user of the same company (active, never
// SATIS — SATIS must never see commission data, see whatsapp-access.ts). The bot
// reads that user's status/role live, so deactivating the user cuts access at once.
async function loadLinkTarget(userId: string, companyId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, role: true, isActive: true, companyId: true },
  });
  return { user, error: whatsAppLinkError(user, companyId) };
}

const addWhatsAppNumberSchema = z.object({
  companyId: z.string().min(1, "Şirket bulunamadı."),
  phoneNumber: phoneNumberSchema,
  userId: z.string().min(1, "Kullanıcı seçin."),
});

export async function addWhatsAppNumberAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!(await hasAdminSession())) {
    return { error: "Yetkisiz erişim." };
  }

  const parsed = addWhatsAppNumberSchema.safeParse({
    companyId: formData.get("companyId"),
    phoneNumber: formData.get("phoneNumber"),
    userId: formData.get("userId"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  const { companyId, phoneNumber, userId } = parsed.data;

  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) {
    return { error: "Şirket bulunamadı." };
  }
  const target = await loadLinkTarget(userId, companyId);
  if (target.error) return { error: target.error };

  const existing = await prisma.whatsAppAuthorization.findUnique({ where: { phoneNumber } });
  if (existing) {
    return {
      error:
        existing.companyId === companyId
          ? "Bu numara zaten bu şirkete tanımlı — listeden başka bir kullanıcıya atayabilirsiniz."
          : "Bu numara başka bir şirkete tanımlı.",
    };
  }

  const created = await prisma.whatsAppAuthorization.create({
    data: { companyId, phoneNumber, userId },
  });

  await createAuditLog({
    companyId,
    action: "WHATSAPP_NUMBER_ADDED",
    entityType: "COMPANY",
    entityId: created.id,
    entityName: maskPhone(phoneNumber),
    newValues: { phone: maskPhone(phoneNumber), user: { id: target.user!.id, name: target.user!.name } },
    metadata: { source: "admin_panel" },
  });

  try {
    await sendWhatsAppWelcomeMessage(phoneNumber);
  } catch (e) {
    console.error("WhatsApp karşılama mesajı gönderilemedi:", errorSummary(e));
  }

  return { success: true };
}

const NOTIFICATION_EVENT_TYPES = [
  "YENI_SATIS",
  "TAHSILAT_EKLENDI",
  "SATIS_IPTAL_EDILDI",
  "KOMISYON_ODENDI",
] as const;

const toggleNotificationSettingSchema = z.object({
  companyId: z.string().min(1, "Şirket bulunamadı."),
  eventType: z.enum(NOTIFICATION_EVENT_TYPES),
  enabled: z.enum(["true", "false"]).transform((v) => v === "true"),
});

export async function toggleNotificationSettingAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!(await hasAdminSession())) {
    return { error: "Yetkisiz erişim." };
  }

  const parsed = toggleNotificationSettingSchema.safeParse({
    companyId: formData.get("companyId"),
    eventType: formData.get("eventType"),
    enabled: formData.get("enabled"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  const { companyId, eventType, enabled } = parsed.data;

  const company = await prisma.company.findUnique({ where: { id: companyId } });
  if (!company) {
    return { error: "Şirket bulunamadı." };
  }

  await prisma.notificationSetting.upsert({
    where: { companyId_eventType: { companyId, eventType } },
    create: { companyId, eventType, enabled },
    update: { enabled },
  });

  await createAuditLog({
    companyId,
    action: "UPDATE",
    entityType: "COMPANY",
    entityId: companyId,
    entityName: company.name,
    newValues: { notificationEventType: eventType, enabled },
    metadata: { source: "admin_panel" },
  });

  return { success: true };
}

const removeWhatsAppNumberSchema = z.object({
  id: z.string().min(1, "Kayıt bulunamadı."),
});

export async function removeWhatsAppNumberAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!(await hasAdminSession())) {
    return { error: "Yetkisiz erişim." };
  }

  const parsed = removeWhatsAppNumberSchema.safeParse({ id: formData.get("id") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }

  const existing = await prisma.whatsAppAuthorization.findUnique({ where: { id: parsed.data.id } });
  if (!existing) {
    return { error: "Kayıt bulunamadı." };
  }

  await prisma.whatsAppAuthorization.delete({ where: { id: parsed.data.id } });

  await createAuditLog({
    companyId: existing.companyId,
    action: "DELETE",
    entityType: "COMPANY",
    entityId: existing.id,
    entityName: maskPhone(existing.phoneNumber),
    oldValues: { phone: maskPhone(existing.phoneNumber), userId: existing.userId },
    metadata: { source: "admin_panel" },
  });

  return { success: true };
}

const assignWhatsAppNumberSchema = z.object({
  id: z.string().min(1, "Kayıt bulunamadı."),
  userId: z.string().min(1, "Kullanıcı seçin."),
});

// Link / reassign a number to a user of the same company. Always allowed — also
// when the current owner is deactivated or the row was never linked.
export async function assignWhatsAppNumberUserAction(
  _prevState: AdminActionState,
  formData: FormData
): Promise<AdminActionState> {
  if (!(await hasAdminSession())) {
    return { error: "Yetkisiz erişim." };
  }
  const parsed = assignWhatsAppNumberSchema.safeParse({ id: formData.get("id"), userId: formData.get("userId") });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
  }
  const existing = await prisma.whatsAppAuthorization.findUnique({
    where: { id: parsed.data.id },
    include: { user: { select: { id: true, name: true } } },
  });
  if (!existing) return { error: "Kayıt bulunamadı." };
  const target = await loadLinkTarget(parsed.data.userId, existing.companyId);
  if (target.error) return { error: target.error };

  await prisma.whatsAppAuthorization.update({ where: { id: existing.id }, data: { userId: parsed.data.userId } });

  await createAuditLog({
    companyId: existing.companyId,
    action: "UPDATE",
    entityType: "COMPANY",
    entityId: existing.id,
    entityName: maskPhone(existing.phoneNumber),
    oldValues: { phone: maskPhone(existing.phoneNumber), user: existing.user },
    newValues: { phone: maskPhone(existing.phoneNumber), user: { id: target.user!.id, name: target.user!.name } },
    metadata: { source: "admin_panel", field: "whatsappNumberUser" },
  });

  return { success: true };
}
