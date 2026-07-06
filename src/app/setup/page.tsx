import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { SetupForm } from "./setup-form";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const companyCount = await prisma.company.count();
  if (companyCount > 0) {
    redirect("/login");
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-semibold text-primary">
            Müşteri Finans Portalı
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            İlk kurulum: şirketinizi ve yönetici hesabınızı oluşturun.
          </p>
        </div>
        <SetupForm />
      </div>
    </div>
  );
}
