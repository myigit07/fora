import { redirect } from "next/navigation";
import { hasAdminSession } from "@/lib/admin-session";
import { CreateCompanyClient } from "../../create-company-client";

export const dynamic = "force-dynamic";

export default async function NewCompanyPage() {
  if (!(await hasAdminSession())) {
    redirect("/admin/login");
  }
  return <CreateCompanyClient />;
}
