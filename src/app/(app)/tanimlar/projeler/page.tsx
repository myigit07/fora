import { requirePermissionPage } from "@/lib/guards";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { ProjelerClient } from "./projeler-client";

export const dynamic = "force-dynamic";

export default async function ProjelerPage() {
  const user = await requirePermissionPage("definitions.view");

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

  return (
    <ProjelerClient
      projects={projects}
      canEdit={can(user.role, "definitions.write")}
      canDelete={can(user.role, "definitions.delete")}
    />
  );
}
