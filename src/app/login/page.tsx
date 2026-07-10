import { Suspense } from "react";
import Image from "next/image";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import HeroWave from "@/components/ui/dynamic-wave-canvas-background";
import { SparklesCore } from "@/components/ui/sparkles";
import { FadeIn } from "@/components/ui/fade-in";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const companyCount = await prisma.company.count();
  if (companyCount === 0) {
    redirect("/setup");
  }

  return (
    <div className="dark relative flex min-h-screen overflow-hidden bg-background text-foreground">
      <HeroWave />

      <div className="relative z-10 hidden w-full max-w-md flex-col items-center justify-center gap-6 p-10 lg:flex xl:max-w-lg">
        <FadeIn className="flex flex-col items-center gap-5">
          <Image
            src="/fora-logo.png"
            alt="FORA"
            width={112}
            height={112}
            className="h-24 w-24 object-contain xl:h-28 xl:w-28"
            priority
          />
          <h1 className="font-heading text-6xl font-bold tracking-tight text-foreground xl:text-7xl">
            FORA
          </h1>
        </FadeIn>

        <FadeIn delay={0.12} className="relative h-px w-full">
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-blue-500 to-transparent blur-sm" />
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-blue-400 to-transparent" />
        </FadeIn>

        <FadeIn delay={0.2} className="relative h-32 w-full">
          <SparklesCore
            background="transparent"
            minSize={0.4}
            maxSize={1.2}
            particleDensity={260}
            particleColor="#4dbfa8"
            speed={1}
            className="h-full w-full"
          />
          <div className="pointer-events-none absolute inset-0 bg-background [mask-image:radial-gradient(220px_120px_at_center,transparent_20%,white)]" />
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
