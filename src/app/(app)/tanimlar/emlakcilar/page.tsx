import { redirect } from "next/navigation";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { EmlakcilarClient } from "./emlakcilar-client";

export const dynamic = "force-dynamic";

export default async function EmlakcilarPage() {
  const user = await requireUserPage();
  // The Acente Kartı carries financial data (bank accounts, commission notes) —
  // SATIS is restricted to /musteri-fisi only, consistent with the other Kartı
  // pages and the "SATIS must never see commission data" rule in CLAUDE.md.
  if (user.role === "SATIS") {
    redirect("/musteri-fisi");
  }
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
    <EmlakcilarClient agents={agents} canEdit={user.role === "FINANS"} />
  );
}
