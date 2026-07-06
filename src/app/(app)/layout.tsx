import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { AppHeader } from "@/components/layout/app-header";
import { TopProgressBar } from "@/components/layout/top-progress-bar";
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

  return (
    <div className="flex min-h-screen">
      <TopProgressBar />
      <AppSidebar userName={user.name} userRole={user.role} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader userName={user.name} userRole={user.role} />
        <main className="flex-1 overflow-y-auto bg-muted/20 p-4 sm:p-6">
          <PageTransition>{children}</PageTransition>
        </main>
      </div>
    </div>
  );
}
