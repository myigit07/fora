import { Building2, ReceiptText } from "lucide-react";
import { requireUser } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { UserMenu } from "@/components/layout/user-menu";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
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
        <div className="flex items-center gap-2.5 text-sidebar-foreground">
          <div className="icon-chip-accent shadow-sm">
            <Building2 className="h-4 w-4 text-primary" />
          </div>
          <span className="font-heading text-sm font-semibold tracking-tight">
            {company?.name ?? "Müşteri Finans Portalı"}
          </span>
        </div>
        <UserMenu name={user.name} role={user.role} />
      </header>

      <main className="relative mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
        <Spotlight className="opacity-60" />
        <FadeIn className="relative z-10">
          <PageHeader
            icon={ReceiptText}
            title="Müşteri Fişi"
            description="Satış kayıtlarını görüntüleyin ve müşteri fişi PDF indirin."
          />
        </FadeIn>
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
