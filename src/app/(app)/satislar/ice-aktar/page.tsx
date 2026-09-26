import { redirect } from "next/navigation";
import { FileSpreadsheet } from "lucide-react";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { ImportClient } from "./import-client";

export const dynamic = "force-dynamic";

export default async function IceAktarPage() {
  const user = await requireUserPage();
  // GEÇİCİ (2026-09-11): SATIS de erişebilir (FINANS ile eşit yazma, kullanıcı kararı);
  // YONETICI salt-okunur engelli kalır. KALICI hâlde: if (user.role !== "FINANS").
  if (user.role !== "FINANS" && user.role !== "SATIS") {
    redirect("/satislar");
  }

  const [projects, agents] = await Promise.all([
    prisma.project.findMany({
      where: { companyId: user.companyId },
      select: {
        id: true,
        name: true,
        apartments: {
          select: { id: true, unitNo: true, status: true, listPriceEur: true },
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
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
        <PageHeader
          icon={FileSpreadsheet}
          title="Excel'den Satış İçe Aktar"
          description="Toplu satış kayıtlarını Excel şablonuyla içe aktarın."
        />
      </FadeIn>
      <ImportClient
        projects={projects.map((p) => ({
          id: p.id,
          name: p.name,
          apartments: p.apartments.map((a) => ({
            id: a.id,
            unitNo: a.unitNo,
            status: a.status,
            listPriceEur: a.listPriceEur == null ? null : Number(a.listPriceEur),
          })),
        }))}
        agents={agents}
      />
    </div>
  );
}
