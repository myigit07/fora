import { redirect } from "next/navigation";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { LogKayitlariClient } from "./log-kayitlari-client";

export const dynamic = "force-dynamic";

export default async function LogKayitlariPage() {
  const user = await requireUserPage();
  // GEÇİCİ (2026-09-11): SATIS de erişebilir — FINANS/YONETICI ile eşit (kullanıcı
  // kararı). KALICI hâlde son `&& user.role !== "SATIS"` kaldırılmalı. bkz. CLAUDE.md.
  if (user.role !== "YONETICI" && user.role !== "FINANS" && user.role !== "SATIS") {
    redirect("/");
  }

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // Haftanın başlangıcı pazartesi (tr-TR).
  const weekStart = new Date(todayStart);
  weekStart.setDate(todayStart.getDate() - ((todayStart.getDay() + 6) % 7));
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [users, todayCount, weekCount, monthCount] = await Promise.all([
    prisma.user.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.auditLog.count({
      where: { companyId: user.companyId, createdAt: { gte: todayStart } },
    }),
    prisma.auditLog.count({
      where: { companyId: user.companyId, createdAt: { gte: weekStart } },
    }),
    prisma.auditLog.count({
      where: { companyId: user.companyId, createdAt: { gte: monthStart } },
    }),
  ]);

  return (
    <LogKayitlariClient
      users={users}
      summary={{ today: todayCount, week: weekCount, month: monthCount }}
    />
  );
}
