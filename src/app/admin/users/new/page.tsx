import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { hasAdminSession } from "@/lib/admin-session";
import { CreateUserClient } from "../../create-user-client";

export const dynamic = "force-dynamic";

export default async function NewUserPage({
  searchParams,
}: {
  searchParams: Promise<{ companyId?: string }>;
}) {
  if (!(await hasAdminSession())) {
    redirect("/admin/login");
  }

  // User creation is only reachable from a specific company's detail page, so
  // the company is fixed by ?companyId=. Without it (or for an unknown id) there
  // is no context — bounce back to the company list.
  const { companyId } = await searchParams;
  if (!companyId) {
    redirect("/admin");
  }

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true, name: true },
  });
  if (!company) {
    redirect("/admin");
  }

  return <CreateUserClient company={company} />;
}
