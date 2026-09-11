import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { MusterilerClient } from "./musteriler-client";

export const dynamic = "force-dynamic";

export default async function MusterilerPage() {
  const user = await requireUserPage();
  // GEÇİCİ (2026-09-11): SATIS erişim kısıtı kaldırıldı — SATIS şu an FINANS/YONETICI
  // ile eşit erişimli (kullanıcı kararı). KALICI hâlde SATIS /musteri-fisi'ye
  // yönlendirilmeli (Müşteri Kartı PII içerir). bkz. CLAUDE.md "Roles".

  // Base customer list (every customer, incl. those with no sales) + ALL company
  // sales with their full buyer set, so each customer is attributed every sale
  // they buy. v2: buyers are contract-level (ContractCustomer), uniform across the
  // contract's daires — not just Sale.customerId.
  const [customers, sales] = await Promise.all([
    prisma.customer.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true, nationality: true, passportNo: true, phone: true, email: true },
      orderBy: { name: "asc" },
    }),
    prisma.sale.findMany({
      where: { companyId: user.companyId },
      select: {
        id: true,
        status: true,
        contractDate: true,
        contractId: true,
        project: { select: { id: true, name: true } },
        apartment: { select: { unitNo: true } },
        contract: {
          select: {
            customers: {
              orderBy: { sortOrder: "asc" },
              select: { customerId: true, ownershipPercent: true },
            },
          },
        },
      },
      orderBy: { contractDate: "desc" },
    }),
  ]);

  // Map each sale under every one of its buyers (contract-level uniform list).
  type RowSale = {
    id: string;
    contractId: string | null;
    status: "AKTIF" | "IPTAL";
    contractDate: string;
    projectId: string;
    projectName: string;
    unitNo: string;
    isCoOwned: boolean;
    ownershipPercent: number;
  };
  const byCustomer = new Map<string, RowSale[]>();
  const push = (customerId: string, rs: RowSale) => {
    const list = byCustomer.get(customerId) ?? [];
    list.push(rs);
    byCustomer.set(customerId, list);
  };
  for (const s of sales) {
    const buyers = s.contract?.customers ?? [];
    const even = buyers.length > 0 ? Math.round((100 / buyers.length) * 100) / 100 : 100;
    for (const b of buyers) {
      push(b.customerId, {
        id: s.id,
        contractId: s.contractId,
        status: s.status,
        contractDate: s.contractDate.toISOString(),
        projectId: s.project.id,
        projectName: s.project.name,
        unitNo: s.apartment.unitNo,
        isCoOwned: buyers.length > 1,
        ownershipPercent: b.ownershipPercent != null ? Number(b.ownershipPercent) : even,
      });
    }
  }

  const rows = customers.map((c) => ({
    id: c.id,
    name: c.name,
    nationality: c.nationality,
    passportNo: c.passportNo,
    phone: c.phone,
    email: c.email,
    sales: byCustomer.get(c.id) ?? [],
  }));

  // Filter option lists derived from the actual data (only projects/nationalities
  // that some customer really has).
  const projectMap = new Map<string, string>();
  for (const s of sales) projectMap.set(s.project.id, s.project.name);
  const projectOptions = [...projectMap.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "tr"));

  const nationalityOptions = [
    ...new Set(
      customers
        .map((c) => c.nationality?.trim())
        .filter((n): n is string => !!n)
    ),
  ].sort((a, b) => a.localeCompare(b, "tr"));

  return (
    <MusterilerClient
      customers={rows}
      projectOptions={projectOptions}
      nationalityOptions={nationalityOptions}
      canEdit={user.role !== "YONETICI"}
    />
  );
}
