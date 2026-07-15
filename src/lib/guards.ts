import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("Oturum bulunamadı.");
  }
  return user;
}

export async function requireFinans() {
  const user = await requireUser();
  if (user.role !== "FINANS") {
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
