import { Suspense } from "react";
import Image from "next/image";
import { redirect } from "next/navigation";
import { Building2, ShieldCheck, TrendingUp, Users } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { WaveCanvasBackground } from "@/components/ui/wave-canvas-background";
import { WovenLightHero } from "@/components/ui/woven-light-hero";
import { Sparkles } from "@/components/ui/sparkles";
import { FadeIn } from "@/components/ui/fade-in";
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
    <div className="dark relative flex min-h-screen overflow-hidden bg-background text-foreground">
      <WaveCanvasBackground />
      <WovenLightHero />

      <div className="relative z-10 hidden w-full max-w-md flex-col justify-between p-10 lg:flex xl:max-w-lg">
        <FadeIn>
          <div className="flex items-center gap-3">
            <div className="icon-chip-accent shrink-0 p-2 shadow-md">
              <Image
                src="/fora-logo.png"
                alt="FORA"
                width={36}
                height={36}
                className="h-full w-full object-contain"
                priority
              />
            </div>
          </div>
          <Sparkles />
        </FadeIn>

        <div className="space-y-8">
          <FadeIn delay={0.05}>
            <h1 className="text-gradient-gold font-heading text-3xl leading-tight font-semibold text-balance xl:text-4xl">
              Gayrimenkul finansmanınız için tek premium panel.
            </h1>
          </FadeIn>
          <div className="space-y-6">
            {TRUST_POINTS.map((point, i) => (
              <FadeIn key={point.title} delay={0.1 + i * 0.06} className="flex items-start gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/5 ring-1 ring-white/10">
                  <point.icon className="h-4 w-4 text-accent" />
                </div>
                <div>
                  <p className="text-sm font-medium">{point.title}</p>
                  <p className="mt-0.5 text-sm text-white/60">
                    {point.description}
                  </p>
                </div>
              </FadeIn>
            ))}
          </div>
        </div>

        <FadeIn delay={0.35} className="flex items-center gap-2 text-xs text-white/50">
          <ShieldCheck className="h-3.5 w-3.5" />
          Verileriniz şirketinize özel, izole ve güvenli şekilde saklanır.
        </FadeIn>
      </div>

      <div className="relative z-10 flex min-h-screen w-full flex-1 items-center justify-center px-4">
        <div className="w-full max-w-sm">
          <div className="mb-8 text-center lg:text-left">
            <div className="mb-4 flex items-center justify-center gap-2 lg:hidden">
              <div className="icon-chip-accent shrink-0 p-1.5 shadow-sm">
                <Image
                  src="/fora-logo.png"
                  alt="FORA"
                  width={28}
                  height={28}
                  className="h-full w-full object-contain"
                  priority
                />
              </div>
            </div>
            <FadeIn delay={0.1}>
              <h1 className="text-gradient-gold font-heading text-2xl font-semibold">
                Tekrar hoş geldiniz
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Devam etmek için hesabınızla giriş yapın.
              </p>
            </FadeIn>
          </div>
          <FadeIn delay={0.18}>
            <Suspense fallback={null}>
              <LoginForm />
            </Suspense>
          </FadeIn>
        </div>
      </div>
    </div>
  );
}
