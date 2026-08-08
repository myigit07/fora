import { redirect } from "next/navigation";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { ProjelerClient } from "./projeler-client";

export const dynamic = "force-dynamic";

export default async function ProjelerPage() {
  const user = await requireUserPage();
  // Projects live under settings (Tanımlar) — SATIS is restricted to
  // /musteri-fisi only.
  if (user.role === "SATIS") {
    redirect("/musteri-fisi");
  }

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

  return <ProjelerClient projects={projects} canEdit={user.role === "FINANS"} />;
}
