import { redirect } from "next/navigation";
import { PlusCircle } from "lucide-react";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { SaleForm } from "../sale-form";

export const dynamic = "force-dynamic";

export default async function YeniSatisPage() {
  const user = await requireUserPage();
  if (user.role !== "FINANS") {
    redirect("/");
  }

  const [projects, apartments, customers, agents, salesReps, salesManagers] = await Promise.all([
    prisma.project.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.apartment.findMany({
      where: { project: { companyId: user.companyId }, status: "MUSAIT" },
      select: {
        id: true,
        projectId: true,
        unitNo: true,
        type: true,
        floor: true,
      },
      orderBy: [{ floor: "asc" }, { unitNo: "asc" }],
    }),
    prisma.customer.findMany({
      where: { companyId: user.companyId },
      select: { id: true, name: true, phone: true },
      orderBy: { name: "asc" },
    }),
    prisma.agent.findMany({
      where: { companyId: user.companyId },
      select: {
        id: true,
        name: true,
        firmName: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.user.findMany({
      where: { companyId: user.companyId, role: "SATIS" },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.user.findMany({
      where: { companyId: user.companyId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return (
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />
      <FadeIn className="relative z-10">
        <PageHeader icon={PlusCircle} title="Yeni Satış" description="Yeni bir daire satışı oluşturun." />
      </FadeIn>
      <div className="relative z-10">
        <SaleForm
          projects={projects}
          apartments={apartments}
          customers={customers}
          agents={agents}
          salesReps={salesReps}
          salesManagers={salesManagers}
        />
      </div>
    </div>
  );
}
