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
    },
    orderBy: { name: "asc" },
  });

  return <MusterilerClient customers={customers} canEdit={user.role === "FINANS"} />;
}
