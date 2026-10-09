import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { can, homeFor, NO_PERMISSION_ERROR, type PermissionCheck } from "@/lib/permissions";

type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

// Server action guard — yetki haritasından (src/lib/permissions.ts) okur. Yetki
// yoksa NO_PERMISSION_ERROR fırlatır; action'ın kendi catch'i bunu { error }
// olarak döndürür, hiçbir veri değişmeden. Liste verilirse herhangi bir anahtar yeterli.
export async function requirePermission(check: PermissionCheck): Promise<CurrentUser> {
  const user = await requireUser();
  if (!can(user.role, check)) {
    throw new Error(NO_PERMISSION_ERROR);
  }
  return user;
}

// Server Component page guard — oturum yoksa /login, yetki yoksa rolün ana
// sayfasına (homeFor) yönlendirir. Sayfa verisi bu çağrıdan SONRA çekilmeli ki
// yetkisiz rol için hiç sorgu çalışmasın. Yalnız sayfalarda (bkz. requireUserPage).
export async function requirePermissionPage(check: PermissionCheck): Promise<CurrentUser> {
  const user = await requireUserPage();
  if (!can(user.role, check)) {
    redirect(homeFor(user.role));
  }
  return user;
}

// API route guard — { user } ya da hazır 401/403 yanıtı döner:
//   const auth = await checkPermissionRoute("agent.fisi");
//   if ("response" in auth) return auth.response;
export async function checkPermissionRoute(
  check: PermissionCheck
): Promise<{ user: CurrentUser } | { response: NextResponse }> {
  const user = await getCurrentUser();
  if (!user) {
    return { response: new NextResponse("Unauthorized", { status: 401 }) };
  }
  if (!can(user.role, check)) {
    return { response: new NextResponse(NO_PERMISSION_ERROR, { status: 403 }) };
  }
  return { user };
}

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("Oturum bulunamadı.");
  }
  return user;
}

export async function requireFinans() {
  const user = await requireUser();
  // GEÇİCİ (2026-09-11): SATIS rolü şu an FINANS ile eşit YAZMA yetkisine sahip
  // (kullanıcı/işveren kararı — güvenlik gözden kaçması DEĞİL). YONETICI salt-okunur
  // kalır. Kapsamlı SATIS/FINANS/YONETICI rol-yetki yeniden yapılandırması planlanıyor;
  // bkz. CLAUDE.md "Roles". KALICI hâlde bu kontrol yalnız `!== "FINANS"` olmalı.
  if (user.role !== "FINANS" && user.role !== "SATIS") {
    throw new Error("Bu işlem için yetkiniz yok.");
  }
  return user;
}

// For Server Component pages only — never use in a "use server" action.
// redirect() throws a Next.js-internal signal that the framework's own
// rendering pipeline must see propagate; every action's `catch (e) { return
// { error: e.message } }` would instead swallow it as a normal error and
// show a garbage message instead of navigating. Pages have no such catch
// wrapping them, so the signal reaches Next.js cleanly and it renders the
// redirect — this is what turns a revoked session (isActive/role changed
// after the JWT was issued, see session.ts) into a clean bounce to /login
// instead of an uncaught-error 500.
export async function requireUserPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}

// Server Component page guard that blocks the SATIS role and bounces them to
// their restricted home (/musteri-fisi). Reports and the Dashboard surface
// revenue/commission figures SATIS must NEVER see (see Roles in CLAUDE.md).
// The middleware (src/proxy.ts) already redirects SATIS off every non-/musteri-fisi
// path, but that is EDGE defense-in-depth only — per the ORTAK-collection-bypass
// lesson, UI hiding + a single edge check are never sufficient; the authoritative
// block lives per page/loader. Same redirect semantics as the tanimlar cards'
// existing SATIS block. Use in pages only (never in a "use server" action — see
// requireUserPage above for why redirect() must reach Next.js uncaught).
export async function requireNonSatisPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  // GEÇİCİ (2026-09-11): SATIS engeli DEVRE DIŞI — SATIS şu an FINANS/YONETICI ile
  // eşit erişimli (kullanıcı/işveren kararı). Fonksiyon yapısı, ileride tek satırla
  // geri restrict edebilmek için korunuyor. KALICI hâlde aşağıdaki blok aktif olmalı:
  //   if (user.role === "SATIS") redirect("/musteri-fisi");
  // Kapsamlı rol/yetki yeniden yapılandırması planlanıyor — bkz. CLAUDE.md "Roles".
  return user;
}
