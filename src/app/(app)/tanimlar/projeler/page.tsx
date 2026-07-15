import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { ProjelerClient } from "./projeler-client";

export const dynamic = "force-dynamic";

export default async function ProjelerPage() {
  const user = await requireUserPage();
  const projects = await prisma.project.findMany({
    where: { companyId: user.companyId },
    select: {
      id: true,
      name: true,
      description: true,
      _count: { select: { apartments: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return <ProjelerClient projects={projects} canEdit={user.role === "FINANS"} />;
}
