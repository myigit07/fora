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

  const customers = await prisma.customer.findMany({
    where: { companyId: user.companyId },
    select: {
      id: true,
      name: true,
      nationality: true,
      passportNo: true,
      phone: true,
      email: true,
      sales: {
        select: {
          id: true,
          status: true,
          contractDate: true,
          project: { select: { id: true, name: true } },
          apartment: { select: { unitNo: true } },
        },
        orderBy: { contractDate: "desc" },
      },
    },
    orderBy: { name: "asc" },
  });

  // A customer can have MANY sales (Customer.sales is one-to-many), each with its
  // own apartment/project and an AKTIF/IPTAL status — flatten to a serialisable
  // shape for the client (Date -> ISO string).
  const rows = customers.map((c) => ({
    id: c.id,
    name: c.name,
    nationality: c.nationality,
    passportNo: c.passportNo,
    phone: c.phone,
    email: c.email,
    sales: c.sales.map((s) => ({
      id: s.id,
      status: s.status,
      contractDate: s.contractDate.toISOString(),
      projectId: s.project.id,
      projectName: s.project.name,
      unitNo: s.apartment.unitNo,
    })),
  }));

  // Filter option lists derived from the actual data (only projects/nationalities
  // that some customer really has).
  const projectMap = new Map<string, string>();
  for (const c of customers) {
    for (const s of c.sales) projectMap.set(s.project.id, s.project.name);
  }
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
