import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { can, homeFor, NO_PERMISSION_ERROR, type PermissionCheck } from "@/lib/permissions";
import { UserError } from "@/lib/user-error";

type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

// Server action guard — yetki haritasından (src/lib/permissions.ts) okur. Yetki
// yoksa NO_PERMISSION_ERROR fırlatır; action'ın kendi catch'i bunu { error }
// olarak döndürür, hiçbir veri değişmeden. Liste verilirse herhangi bir anahtar yeterli.
export async function requirePermission(check: PermissionCheck): Promise<CurrentUser> {
  const user = await requireUser();
  if (!can(user.role, check)) {
    throw new UserError(NO_PERMISSION_ERROR);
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
    throw new UserError("Oturum bulunamadı.");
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
