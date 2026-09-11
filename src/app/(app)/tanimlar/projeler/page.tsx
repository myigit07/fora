import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { ProjelerClient } from "./projeler-client";

export const dynamic = "force-dynamic";

export default async function ProjelerPage() {
  const user = await requireUserPage();
  // GEÇİCİ (2026-09-11): SATIS erişim kısıtı kaldırıldı — SATIS şu an FINANS/YONETICI
  // ile eşit erişimli (kullanıcı kararı). KALICI hâlde SATIS /musteri-fisi'ye
  // yönlendirilmeli. bkz. CLAUDE.md "Roles".

  const projects = await prisma.project.findMany({
    where: { companyId: user.companyId },
    select: {
      id: true,
      name: true,
      description: true,
      projectType: true,
      blockCount: true,
      completionPercent: true,
      _count: { select: { apartments: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return <ProjelerClient projects={projects} canEdit={user.role !== "YONETICI"} />;
}
