import { requirePermissionPage } from "@/lib/guards";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { EmlakcilarClient } from "./emlakcilar-client";

export const dynamic = "force-dynamic";

export default async function EmlakcilarPage() {
  const user = await requirePermissionPage("definitions.view");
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
    <EmlakcilarClient
      agents={agents}
      canEdit={can(user.role, "definitions.write")}
      canDelete={can(user.role, "definitions.delete")}
    />
  );
}
