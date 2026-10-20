import Link from "next/link";
import { Building2 } from "lucide-react";
import { requirePermissionPage } from "@/lib/guards";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { listRestoreScript } from "@/lib/list-filter-storage";
import { getCspNonce } from "@/lib/csp-nonce";
import { DairelerClient } from "./daireler-client";

export const dynamic = "force-dynamic";

export default async function DairelerPage() {
  const user = await requirePermissionPage("definitions.view");
  const [projects, typeOptions, facadeOptions] = await Promise.all([
    prisma.project.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true },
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

  // Filtreler (proje/durum/daire no) istemci tarafında ve URL'de değil
  // (sessionStorage, daireler-client): sunucu firmanın tüm dairelerini yükler.
  const apartments = await prisma.apartment.findMany({
    where: { project: { companyId: user.companyId } },
    select: {
      id: true,
      unitNo: true,
      floor: true,
      type: true,
      orientation: true,
      areaM2: true,
      // Liste Fiyatı (Brüt) = Daire Kartı fiyatı (kendi para biriminde); Liste
      // Fiyatı (Net) istemcide calcListPriceNet ile türetilir (saklanmaz).
      listPrice: true,
      listPriceCurrency: true,
      status: true,
      // Gösterilen durum, ham status alanından DEĞİL, gerçek aktif satış
      // varlığından türetilir (bkz. daireler-client deriveDisplayStatus). Böylece
      // stale SATILDI verisi bir daha "satıldı" görünmez. Ham status yalnız
      // MUSAIT/REZERVE ayrımı için (düzenleme + rezerve işareti) taşınır.
      sales: { where: { status: "AKTIF" }, select: { id: true }, take: 1 },
      projectId: true,
      project: { select: { name: true } },
    },
    orderBy: [{ floor: "asc" }, { unitNo: "asc" }],
  });

  return (
    <>
      {/* Kayıtlı filtre varsa hydration'dan önce sonuçları gizle (iskelet göster). */}
      <script
        nonce={await getCspNonce()}
        dangerouslySetInnerHTML={{ __html: listRestoreScript("daireler") }}
      />
      <DairelerClient
        projects={projects}
        typeOptions={typeOptions.map((t) => t.name)}
        facadeOptions={facadeOptions.map((f) => f.name)}
        apartments={apartments.map((a) => ({
          id: a.id,
          unitNo: a.unitNo,
          floor: a.floor,
          type: a.type,
          orientation: a.orientation,
          areaM2: a.areaM2.toString(),
          listPrice: a.listPrice !== null ? Number(a.listPrice) : null,
          listPriceCurrency: a.listPriceCurrency,
          status: a.status,
          hasActiveSale: a.sales.length > 0,
          projectId: a.projectId,
          projectName: a.project.name,
        }))}
        canEdit={can(user.role, "definitions.write")}
        canDelete={can(user.role, "definitions.delete")}
        canImport={can(user.role, "definitions.import")}
      />
    </>
  );
}
