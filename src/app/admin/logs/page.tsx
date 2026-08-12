import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { hasAdminSession } from "@/lib/admin-session";
import { LogsClient } from "./logs-client";

export const dynamic = "force-dynamic";

export default async function AdminLogsPage() {
  if (!(await hasAdminSession())) {
    redirect("/admin/login");
  }

  const companies = await prisma.company.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  return <LogsClient companies={companies} />;
}
