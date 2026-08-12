import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { hasAdminSession } from "@/lib/admin-session";
import { CompanyListClient } from "./company-list-client";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  if (!(await hasAdminSession())) {
    redirect("/admin/login");
  }

  const companies = await prisma.company.findMany({
    select: {
      id: true,
      name: true,
      createdAt: true,
      _count: { select: { users: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <CompanyListClient
      companies={companies.map((c) => ({
        id: c.id,
        name: c.name,
        createdAt: c.createdAt.toISOString(),
        userCount: c._count.users,
      }))}
    />
  );
}
