import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { FirmaAyarlariClient } from "./firma-ayarlari-client";

export const dynamic = "force-dynamic";

export default async function FirmaAyarlariPage() {
  const user = await requireUserPage();
  const company = await prisma.company.findUniqueOrThrow({
    where: { id: user.companyId },
    select: { name: true, logoUrl: true },
  });

  return (
    <FirmaAyarlariClient
      company={company}
      canEdit={user.role === "FINANS"}
    />
  );
}
