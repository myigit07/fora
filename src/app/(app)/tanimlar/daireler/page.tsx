import Link from "next/link";
import { Building2 } from "lucide-react";
import { requireUser } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DairelerClient } from "./daireler-client";

export const dynamic = "force-dynamic";

export default async function DairelerPage({
  searchParams,
}: {
  searchParams: { projectId?: string };
}) {
  const user = await requireUser();
  const projects = await prisma.project.findMany({
    where: { companyId: user.companyId },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  if (projects.length === 0) {
    return (
      <div className="card-surface">
        <EmptyState
          icon={Building2}
          title="Henüz proje bulunmuyor"
          description="Daire eklemek için önce bir proje oluşturmalısınız."
          action={
            <Link href="/tanimlar/projeler">
              <Button variant="outline">Projeler sayfasına git</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const selectedProjectId =
    searchParams.projectId &&
    projects.some((p) => p.id === searchParams.projectId)
      ? searchParams.projectId
      : projects[0].id;

  const apartments = await prisma.apartment.findMany({
    where: { projectId: selectedProjectId },
    select: {
      id: true,
      unitNo: true,
      floor: true,
      type: true,
      orientation: true,
      areaM2: true,
      status: true,
    },
    orderBy: [{ floor: "asc" }, { unitNo: "asc" }],
  });

  return (
    <DairelerClient
      projects={projects}
      selectedProjectId={selectedProjectId}
      apartments={apartments.map((a) => ({
        ...a,
        areaM2: a.areaM2.toString(),
      }))}
      canEdit={user.role === "FINANS"}
    />
  );
}
