import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { AppHeader } from "@/components/layout/app-header";
import { NProgressBar } from "@/components/layout/nprogress-bar";
import { PageTransition } from "@/components/layout/page-transition";

export const dynamic = "force-dynamic";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const company = await prisma.company.findUnique({
    where: { id: user.companyId },
    select: { logoUrl: true },
  });

  return (
    <div className="flex min-h-screen">
      <NProgressBar />
      <AppSidebar
        userName={user.name}
        userRole={user.role}
        companyLogoUrl={company?.logoUrl ?? null}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader
          userName={user.name}
          userRole={user.role}
          companyLogoUrl={company?.logoUrl ?? null}
        />
        {/* İçerik dolgusu masaüstü kök 14px'te 16px / lg 20px (Genel Bakış
            sarmalayıcısı aynı değerleri negatif margin ile kullanır). */}
        <main className="flex-1 overflow-y-auto bg-muted/20 p-[1.1429rem] lg:p-[1.4286rem]">
          <PageTransition>{children}</PageTransition>
        </main>
      </div>
    </div>
  );
}
