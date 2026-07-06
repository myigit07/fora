import { redirect } from "next/navigation";
import { requireUser } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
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
      <h1 className="text-lg font-semibold text-gradient-primary">
        Excel&apos;den Satış İçe Aktar
      </h1>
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
