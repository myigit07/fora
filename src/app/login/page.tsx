import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Building2, ShieldCheck, TrendingUp, Users } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

const TRUST_POINTS = [
  {
    icon: Building2,
    title: "Çoklu Proje Takibi",
    description: "Tüm projelerinizi, dairelerinizi ve satışlarınızı tek panelden yönetin.",
  },
  {
    icon: TrendingUp,
    title: "Gerçek Zamanlı Tahsilat",
    description: "Taksit planları, tahsilatlar ve vadesi geçen bakiyeleri anlık izleyin.",
  },
  {
    icon: Users,
    title: "Emlakçı & Komisyon Yönetimi",
    description: "Komisyon oranlarını ve ödemelerini şeffaf biçimde takip edin.",
  },
];

export default async function LoginPage() {
  const companyCount = await prisma.company.count();
  if (companyCount === 0) {
    redirect("/setup");
  }

  return (
    <div className="flex min-h-screen">
      <div className="relative hidden w-full max-w-md flex-col justify-between overflow-hidden bg-gradient-hero p-10 text-white lg:flex xl:max-w-lg">
        <div className="flex items-center gap-3">
          <div className="icon-chip-accent shadow-md">
            <Building2 className="h-4.5 w-4.5 text-primary" />
          </div>
          <span className="font-heading text-lg font-semibold tracking-tight">
            Müşteri Finans Portalı
          </span>
        </div>

        <div className="space-y-8">
          <h1 className="font-heading text-3xl leading-tight font-semibold text-balance xl:text-4xl">
            Gayrimenkul finansmanınız için{" "}
            <span className="text-accent">tek premium panel.</span>
          </h1>
          <div className="space-y-6">
            {TRUST_POINTS.map((point) => (
              <div key={point.title} className="flex items-start gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                  <point.icon className="h-4 w-4 text-accent" />
                </div>
                <div>
                  <p className="text-sm font-medium">{point.title}</p>
                  <p className="mt-0.5 text-sm text-white/60">
                    {point.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-white/50">
          <ShieldCheck className="h-3.5 w-3.5" />
          Verileriniz şirketinize özel, izole ve güvenli şekilde saklanır.
        </div>
      </div>

      <div className="flex min-h-screen w-full flex-1 items-center justify-center bg-muted/30 px-4">
        <div className="w-full max-w-sm">
          <div className="mb-8 text-center lg:text-left">
            <div className="mb-4 flex items-center justify-center gap-2 lg:hidden">
              <div className="icon-chip-accent shadow-sm">
                <Building2 className="h-4 w-4 text-primary" />
              </div>
              <span className="font-heading text-base font-semibold tracking-tight text-foreground">
                Müşteri Finans Portalı
              </span>
            </div>
            <h1 className="font-heading text-2xl font-semibold text-foreground">
              Tekrar hoş geldiniz
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Devam etmek için hesabınızla giriş yapın.
            </p>
          </div>
          <Suspense fallback={null}>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
