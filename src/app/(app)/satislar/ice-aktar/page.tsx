import { redirect } from "next/navigation";
import { FileSpreadsheet } from "lucide-react";
import { requireUser } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/layout/page-header";
import { ImportClient } from "./import-client";

export const dynamic = "force-dynamic";

export default async function IceAktarPage() {
  const user = await requireUser();
  if (user.role !== "FINANS") {
    redirect("/satislar");
  }

  const [projects, agents] = await Promise.all([
    prisma.project.findMany({
      where: { companyId: user.companyId },
      select: {
        id: true,
        name: true,
        apartments: {
          select: { id: true, unitNo: true, status: true },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.agent.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        icon={FileSpreadsheet}
        title="Excel'den Satış İçe Aktar"
        description="Toplu satış kayıtlarını Excel şablonuyla içe aktarın."
      />
      <ImportClient
        projects={projects.map((p) => ({
          id: p.id,
          name: p.name,
          apartments: p.apartments.map((a) => ({
            id: a.id,
            unitNo: a.unitNo,
            status: a.status,
          })),
        }))}
        agents={agents}
      />
    </div>
  );
}
