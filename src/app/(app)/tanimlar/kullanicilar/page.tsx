import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { KullanicilarClient } from "./kullanicilar-client";

export const dynamic = "force-dynamic";

export default async function KullanicilarPage() {
  const user = await requireUserPage();
  const users = await prisma.user.findMany({
    where: { companyId: user.companyId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
    },
    orderBy: { createdAt: "asc" },
  });

  return (
    <KullanicilarClient users={users} canEdit={user.role !== "YONETICI"} />
  );
}
