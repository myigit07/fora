import { redirect } from "next/navigation";
import { Building2 } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { SetupForm } from "./setup-form";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const companyCount = await prisma.company.count();
  if (companyCount > 0) {
    redirect("/login");
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mb-4 flex items-center justify-center gap-2">
            <div className="icon-chip-accent shadow-sm">
              <Building2 className="h-4 w-4 text-primary" />
            </div>
            <span className="font-heading text-base font-semibold tracking-tight text-foreground">
              Müşteri Finans Portalı
            </span>
          </div>
          <h1 className="font-heading text-2xl font-semibold text-foreground">
            İlk Kurulum
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Şirketinizi ve yönetici hesabınızı oluşturarak başlayın.
          </p>
        </div>
        <SetupForm />
      </div>
    </div>
  );
}
