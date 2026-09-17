import { Suspense } from "react";
import Image from "next/image";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { VantaNetBackground } from "@/components/ui/vanta-net-background";
import { FadeIn } from "@/components/ui/fade-in";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  // No public "first-run setup" flow: company creation is owner-only via the
  // ADMIN_SECRET-gated /admin panel. On an empty database the login form simply
  // renders (no one can sign in until the owner bootstraps a company + user in
  // /admin), so there is intentionally no companyCount → /setup redirect here.

  // Bounce an already-authenticated user home. getCurrentUser re-fetches the
  // user from the DB and returns null for a deactivated/removed account, so a
  // revoked session simply sees the login page (no redirect loop). This used to
  // live in the middleware, but a DB check can't run in that runtime.
  const currentUser = await getCurrentUser();
  if (currentUser) {
    // GEÇİCİ (2026-09-11): SATIS de "/" (dashboard) ana sayfasına gider — şu an
    // FINANS/YONETICI ile eşit erişimli (kullanıcı kararı). KALICI hâlde SATIS
    // "/musteri-fisi"ye yönlenmeli. bkz. CLAUDE.md "Roles".
    redirect("/");
  }

  return (
    <div className="legacy-theme dark relative flex h-dvh items-center justify-center overflow-hidden bg-background text-foreground sm:min-h-screen sm:h-auto">
      <div className="absolute inset-0 h-full w-full">
        <VantaNetBackground className="h-full w-full" />
      </div>

      <div className="relative z-10 flex w-full flex-col items-center gap-4 px-4 sm:gap-6">
        <FadeIn className="flex flex-col items-center gap-3">
          <Image
            src="/fora-logo.png"
            alt="FORA"
            width={72}
            height={72}
            className="h-14 w-14 object-contain"
            priority
          />
          <h1 className="font-heading text-4xl font-bold tracking-tight text-foreground">
            FORA
          </h1>
        </FadeIn>

        <FadeIn delay={0.1} className="text-center">
          <h2 className="text-gradient-gold font-heading text-2xl font-semibold">
            Tekrar hoş geldiniz
          </h2>
          <p className="mt-1 text-sm text-muted-foreground sm:mt-2">
            Devam etmek için hesabınızla giriş yapın.
          </p>
        </FadeIn>

        <FadeIn delay={0.18}>
          <Suspense fallback={null}>
            <LoginForm />
          </Suspense>
        </FadeIn>
      </div>
    </div>
  );
}
