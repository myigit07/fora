import { prisma } from "@/lib/prisma";
import { isValidAdminSecret } from "@/lib/admin-secret";
import { LogsClient } from "./logs-client";

export const dynamic = "force-dynamic";

export default async function AdminLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ secret?: string }>;
}) {
  const resolvedSearchParams = await searchParams;
  if (!isValidAdminSecret(resolvedSearchParams.secret)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
        <p className="text-sm text-muted-foreground">404 — Bu sayfa bulunamadı.</p>
      </div>
    );
  }

  const companies = await prisma.company.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  return <LogsClient secret={resolvedSearchParams.secret!} companies={companies} />;
}
