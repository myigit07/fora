import { requirePermissionPage } from "@/lib/guards";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { listRestoreScript } from "@/lib/list-filter-storage";
import { getCspNonce } from "@/lib/csp-nonce";
import { SatislarClient } from "./satislar-client";
import { loadSatislarPage, PAGE_SIZE } from "./list-data";

export const dynamic = "force-dynamic";

// Filtreler URL'de değil (sessionStorage, satislar-client). Sunucu ilk açılışta
// filtresiz 1. sayfayı verir; kayıtlı filtre varsa istemci listeyi aksiyonla ister.
export default async function SatislarPage() {
  const user = await requirePermissionPage("contract.view");
  const [initial, projects, agents, apartmentTypes, salesRepUsers] = await Promise.all([
    loadSatislarPage(user.companyId, {}, 1),
    prisma.project.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.agent.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.apartment.findMany({
      where: { project: { companyId: user.companyId } },
      select: { type: true },
      distinct: ["type"],
      orderBy: { type: "asc" },
    }),
    // "Güncel Satış Temsilcisi" filter — every active company user (no role
    // restriction) PLUS any deactivated user still assigned as a current rep, so
    // their contracts stay filterable (shown with "(pasif)").
    prisma.user.findMany({
      where: {
        companyId: user.companyId,
        OR: [{ isActive: true }, { currentSalesRepFor: { some: {} } }],
      },
      select: { id: true, name: true, isActive: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const salesReps = salesRepUsers.map((u) => ({
    id: u.id,
    name: u.isActive ? u.name : `${u.name} (pasif)`,
  }));

  return (
    <>
      {/* Kayıtlı filtre varsa hydration'dan önce sonuçları gizle (iskelet göster). */}
      <script nonce={await getCspNonce()} dangerouslySetInnerHTML={{ __html: listRestoreScript("satislar") }} />
      <SatislarClient
        initial={initial}
        pageSize={PAGE_SIZE}
        projects={projects}
        agents={agents}
        types={apartmentTypes.map((t) => t.type)}
        salesReps={salesReps}
        canCreate={can(user.role, "sale.create")}
        canImport={can(user.role, "sale.import")}
      />
    </>
  );
}
