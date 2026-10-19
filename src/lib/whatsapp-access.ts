import { prisma } from "@/lib/prisma";
import type { Role } from "@/generated/prisma/client";

// WhatsApp access is tied to a user account: a number is served only while the
// user it is linked to exists, is active, belongs to the number's company and is
// NOT SATIS. Status and role are read LIVE from the user on every message (never a
// copy on the authorization row), so deactivating the user or changing their role
// takes effect on the very next message. A number without a linked user is never
// served. Same rule for outgoing notifications.

type LinkedUser = { isActive: boolean; role: Role; companyId: string } | null;

/** The role to serve the number with, or null when it must not be served. */
export function servedWhatsAppRole(auth: { companyId: string; user: LinkedUser }): Role | null {
  const u = auth.user;
  if (!u || !u.isActive || u.companyId !== auth.companyId || u.role === "SATIS") return null;
  return u.role;
}

/** Commission tool only while the linked user is CURRENTLY FINANS/YONETICI. */
export function canSeeCommissionData(role: Role | null): boolean {
  return role === "FINANS" || role === "YONETICI";
}

/** Whether `user` may be linked to a number of `companyId` (admin panel check). */
export function whatsAppLinkError(user: LinkedUser, companyId: string): string | null {
  if (!user || user.companyId !== companyId) return "Kullanıcı bu şirkette bulunamadı.";
  if (!user.isActive) return "Pasif bir kullanıcıya numara bağlanamaz.";
  if (user.role === "SATIS") return "Satış rolündeki kullanıcıya WhatsApp numarası bağlanamaz.";
  return null;
}

export type WhatsAppAccess = {
  company: { id: string; name: string };
  role: Role;
  user: { id: string; name: string; email: string };
};

export async function resolveWhatsAppAccess(phone: string): Promise<WhatsAppAccess | null> {
  const auth = await prisma.whatsAppAuthorization.findUnique({
    where: { phoneNumber: phone },
    select: {
      companyId: true,
      company: { select: { id: true, name: true } },
      user: { select: { id: true, name: true, email: true, isActive: true, role: true, companyId: true } },
    },
  });
  if (!auth?.user) return null;
  const role = servedWhatsAppRole(auth);
  if (!role) return null;
  const { id, name, email } = auth.user;
  return { company: auth.company, role, user: { id, name, email } };
}

/** Numbers that receive company notifications (linked, active, FINANS/YONETICI). */
export async function whatsAppNotificationRecipients(companyId: string): Promise<string[]> {
  const rows = await prisma.whatsAppAuthorization.findMany({
    where: { companyId, user: { companyId, isActive: true, role: { in: ["YONETICI", "FINANS"] } } },
    select: { phoneNumber: true },
  });
  return rows.map((r) => r.phoneNumber);
}
