import { redirect } from "next/navigation";
import { hasAdminSession } from "@/lib/admin-session";
import { AdminLoginClient } from "../admin-login-client";

export const dynamic = "force-dynamic";

export default async function AdminLoginPage() {
  if (await hasAdminSession()) {
    redirect("/admin");
  }
  return <AdminLoginClient />;
}
