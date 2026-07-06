import { Building } from "lucide-react";
import { requireUser } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { UserMenu } from "@/components/layout/user-menu";
import { MusteriFisiClient } from "./musteri-fisi-client";

export const dynamic = "force-dynamic";

export default async function MusteriFisiPage() {
  const user = await requireUser();

  const [company, sales] = await Promise.all([
    prisma.company.findUnique({
      where: { id: user.companyId },
      select: { name: true },
    }),
    prisma.sale.findMany({
      where: { companyId: user.companyId },
      select: {
        id: true,
        salePriceEur: true,
        status: true,
        project: { select: { name: true } },
        apartment: { select: { unitNo: true } },
        customer: { select: { name: true } },
      },
      orderBy: { contractDate: "desc" },
    }),
  ]);

  return (
    <div className="min-h-screen bg-muted/20">
      <header className="flex h-14 items-center justify-between border-b bg-sidebar px-4">
        <div className="flex items-center gap-2 text-sidebar-foreground">
          <Building className="h-5 w-5 text-sidebar-primary" />
          <span className="text-sm font-semibold">
            {company?.name ?? "Müşteri Finans Portalı"}
          </span>
        </div>
        <UserMenu name={user.name} role={user.role} />
      </header>

      <main className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
        <h1 className="text-lg font-semibold text-gradient-primary">Müşteri Fişi</h1>
        <MusteriFisiClient
          sales={sales.map((s) => ({
            id: s.id,
            customerName: s.customer.name,
            projectName: s.project.name,
            unitNo: s.apartment.unitNo,
            salePriceEur: s.salePriceEur.toString(),
            status: s.status,
          }))}
        />
      </main>
    </div>
  );
}
