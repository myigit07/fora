import Link from "next/link";
import { Building2 } from "lucide-react";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { DairelerClient } from "./daireler-client";

export const dynamic = "force-dynamic";

export default async function DairelerPage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string }>;
}) {
  const user = await requireUserPage();
  const resolvedSearchParams = await searchParams;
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

  const ALL_PROJECTS = "__all__";
  const selectedProjectId =
    resolvedSearchParams.projectId &&
    (resolvedSearchParams.projectId === ALL_PROJECTS ||
      projects.some((p) => p.id === resolvedSearchParams.projectId))
      ? resolvedSearchParams.projectId
      : ALL_PROJECTS;

  const apartments = await prisma.apartment.findMany({
    where:
      selectedProjectId === ALL_PROJECTS
        ? { project: { companyId: user.companyId } }
        : { projectId: selectedProjectId },
    select: {
      id: true,
      unitNo: true,
      floor: true,
      type: true,
      orientation: true,
      areaM2: true,
      status: true,
      project: { select: { name: true } },
    },
    orderBy: [{ floor: "asc" }, { unitNo: "asc" }],
  });

  return (
    <DairelerClient
      projects={projects}
      selectedProjectId={selectedProjectId}
      apartments={apartments.map((a) => ({
        id: a.id,
        unitNo: a.unitNo,
        floor: a.floor,
        type: a.type,
        orientation: a.orientation,
        areaM2: a.areaM2.toString(),
        status: a.status,
        projectName: a.project.name,
      }))}
      canEdit={user.role === "FINANS"}
    />
  );
}
