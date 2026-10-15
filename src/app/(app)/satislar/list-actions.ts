"use server";

import { requirePermission } from "@/lib/guards";
import type { SalesFilterParams } from "@/lib/sale-filters";
import { loadSatislarPage, type SatislarPageData } from "./list-data";
import { errorSummary } from "@/lib/log-safe";

// Satış Sözleşmeleri filtre + sayfalama. Filtreler URL'de değil, sekmenin
// sessionStorage'ında tutulur; liste bu aksiyonla istenir (sayfa ilk açılışta
// filtresiz 1. sayfayı sunucudan alır). Sorgu her zaman oturumdaki firmayla sınırlı.

export type SatislarListFilters = {
  projectId: string;
  agentId: string;
  type: string;
  from: string;
  to: string;
  customer: string;
  unitNo: string;
  showCancelled: boolean;
  percentRange: string;
  sozlesmeNo: string;
  salesRep: string;
  minTutar: string;
  maxTutar: string;
};

const MAX_LEN = 200;
const str = (v: unknown) => (typeof v === "string" ? v.slice(0, MAX_LEN) : "");

// Aksiyon herkese açık bir uç noktadır: gelen değerleri yalnız beklenen alanlara
// ve düz metne indir (fetchFilteredSales boş metni "filtre yok" sayar).
function toSalesFilterParams(f: Partial<SatislarListFilters>): SalesFilterParams {
  return {
    projectId: str(f.projectId) || undefined,
    agentId: str(f.agentId) || undefined,
    type: str(f.type) || undefined,
    from: str(f.from) || undefined,
    to: str(f.to) || undefined,
    customer: str(f.customer) || undefined,
    unitNo: str(f.unitNo) || undefined,
    showCancelled: f.showCancelled === true ? "1" : undefined,
    percentRange: str(f.percentRange) || undefined,
    sozlesmeNo: str(f.sozlesmeNo) || undefined,
    salesRep: str(f.salesRep) || undefined,
    minTutar: str(f.minTutar) || undefined,
    maxTutar: str(f.maxTutar) || undefined,
  };
}

export async function querySatislarList(
  filters: Partial<SatislarListFilters>,
  page: number
): Promise<{ data: SatislarPageData } | { error: string }> {
  try {
    const user = await requirePermission("contract.view");
    const n = Number(page);
    const data = await loadSatislarPage(
      user.companyId,
      toSalesFilterParams(filters ?? {}),
      Number.isFinite(n) ? n : 1
    );
    return { data };
  } catch (e) {
    console.error("[querySatislarList]", errorSummary(e));
    return { error: "Liste yüklenemedi. Lütfen tekrar deneyin." };
  }
}
