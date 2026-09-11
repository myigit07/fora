import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { EmlakcilarClient } from "./emlakcilar-client";

export const dynamic = "force-dynamic";

export default async function EmlakcilarPage() {
  const user = await requireUserPage();
  // The Acente Kartı carries financial data (bank accounts, commission notes) —
  // GEÇİCİ (2026-09-11): SATIS erişim kısıtı kaldırıldı — SATIS şu an FINANS/YONETICI
  // ile eşit erişimli (komisyon görünürlüğü dahil, kullanıcı kararı). KALICI hâlde
  // SATIS /musteri-fisi'ye yönlendirilmeli. bkz. CLAUDE.md "Roles".
  const agents = await prisma.agent.findMany({
    where: { companyId: user.companyId },
    select: {
      id: true,
      name: true,
      firmName: true,
      phone: true,
      email: true,
    },
    orderBy: { name: "asc" },
  });

  return (
    <EmlakcilarClient agents={agents} canEdit={user.role !== "YONETICI"} />
  );
}
