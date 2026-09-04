import { redirect } from "next/navigation";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { MusterilerClient } from "./musteriler-client";

export const dynamic = "force-dynamic";

export default async function MusterilerPage() {
  const user = await requireUserPage();
  // Customers hold sensitive PII (passport data) and live under settings —
  // SATIS is restricted to /musteri-fisi only.
  if (user.role === "SATIS") {
    redirect("/musteri-fisi");
  }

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
        customerId: true,
        project: { select: { id: true, name: true } },
        apartment: { select: { unitNo: true } },
        contract: {
          select: { customers: { select: { customerId: true, ownershipPercent: true } } },
        },
      },
      orderBy: { contractDate: "desc" },
    }),
  ]);

  // Map each sale under every one of its buyers. Legacy sales without a contract
  // buyer list fall back to the primary (Sale.customerId), so nothing is lost.
  type RowSale = {
    id: string;
    status: "AKTIF" | "IPTAL";
    contractDate: string;
    projectId: string;
    projectName: string;
    unitNo: string;
    isPrimary: boolean;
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
    const links = s.contract?.customers ?? [];
    const buyers =
      links.length > 0
        ? links
        : [{ customerId: s.customerId, ownershipPercent: null as number | null }];
    const even = buyers.length > 0 ? Math.round((100 / buyers.length) * 100) / 100 : 100;
    for (const b of buyers) {
      push(b.customerId, {
        id: s.id,
        status: s.status,
        contractDate: s.contractDate.toISOString(),
        projectId: s.project.id,
        projectName: s.project.name,
        unitNo: s.apartment.unitNo,
        isPrimary: s.customerId === b.customerId,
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
      canEdit={user.role === "FINANS"}
    />
  );
}
