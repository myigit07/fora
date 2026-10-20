"use server";

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/guards";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import { actionErrorMessage } from "@/lib/action-error";

export type QuickCollectionSaleOption = {
  saleId: string;
  projectId: string;
  projectName: string;
  unitNo: string;
  customerName: string;
};

// Yetkisiz çağrı diğer action'larla aynı biçimde { error } döner (istemci dizi
// değilse boş listeye düşer).
export async function getActiveSalesForQuickCollection(): Promise<
  QuickCollectionSaleOption[] | { error: string }
> {
  let user;
  try {
    user = await requirePermission("payment.quickCollection");
  } catch (e) {
    return { error: actionErrorMessage(e, "satislar/quick-collection-actions:getActiveSalesForQuickCollection") };
  }

  const sales = await prisma.sale.findMany({
    // ORTAK-mode sales are excluded on purpose: this sidebar picker is a
    // Proje → Daire (single-apartment) flow, and an ORTAK contract's tahsilat is
    // contract-level (spans several apartments), which doesn't fit the daire-centric
    // model without reworking the picker. Contract-level entry for ORTAK is handled
    // by the search bar's collapsed contract row (→ createContractCollection) and
    // the Sözleşme Kartı's "Tahsilat Ekle" button. Offering ORTAK sales here would
    // create an invisible per-Sale collection (also blocked by createCollection's
    // server guard). DAIRE_BAZLI + legacy null-contract sales stay eligible.
    where: {
      companyId: user.companyId,
      status: "AKTIF",
      NOT: { contract: { paymentEntryMode: "ORTAK" } },
    },
    select: {
      id: true,
      project: { select: { id: true, name: true } },
      apartment: { select: { unitNo: true } },
      // v2: buyer name(s) from the contract's uniform buyer list.
      contract: {
        select: {
          customers: {
            orderBy: { sortOrder: "asc" },
            select: { customer: { select: { name: true } } },
          },
        },
      },
    },
    orderBy: [{ project: { name: "asc" } }, { apartment: { unitNo: "asc" } }],
  });

  return sales.map((s) => ({
    saleId: s.id,
    projectId: s.project.id,
    projectName: s.project.name,
    unitNo: s.apartment.unitNo,
    customerName: saleBuyerDisplayName(s),
  }));
}
