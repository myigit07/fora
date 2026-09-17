import { redirect } from "next/navigation";
import { FileSpreadsheet } from "lucide-react";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { ImportClient } from "./import-client";

export const dynamic = "force-dynamic";

export default async function DaireIceAktarPage() {
  const user = await requireUserPage();
  // GEÇİCİ (2026-09-11): SATIS de erişebilir (FINANS ile eşit yazma, kullanıcı kararı);
  // YONETICI salt-okunur engelli kalır. KALICI hâlde: if (user.role !== "FINANS").
  if (user.role !== "FINANS" && user.role !== "SATIS") {
    redirect("/tanimlar/daireler");
  }

  const [projects, typeOptions, facadeOptions] = await Promise.all([
    prisma.project.findMany({
      where: { companyId: user.companyId },
      select: {
        id: true,
        name: true,
        apartments: { select: { unitNo: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.apartmentTypeOption.findMany({
      where: { companyId: user.companyId, isActive: true },
      select: { name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.facadeOption.findMany({
      where: { companyId: user.companyId, isActive: true },
      select: { name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  return (
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
        <PageHeader
          icon={FileSpreadsheet}
          title="Excel'den Daire İçe Aktar"
          description="Toplu daire kayıtlarını Excel şablonuyla içe aktarın."
        />
      </FadeIn>
      <ImportClient
        references={{
          projects: projects.map((p) => ({
            id: p.id,
            name: p.name,
            unitNos: p.apartments.map((a) => a.unitNo),
          })),
          typeOptions: typeOptions.map((t) => t.name),
          facadeOptions: facadeOptions.map((f) => f.name),
        }}
      />
    </div>
  );
}
