import { prisma } from "@/lib/prisma";
import { isValidAdminSecret } from "@/lib/admin-secret";
import { AdminClient } from "./admin-client";

export const dynamic = "force-dynamic";

export default async function AdminPage({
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

  const [companies, expenseItems, apartmentTypes, facadeOptions, currencyOptions] =
    await Promise.all([
    prisma.company.findMany({
      select: {
        id: true,
        name: true,
        createdAt: true,
        users: {
          select: { id: true, name: true, email: true, role: true, isActive: true },
          orderBy: { name: "asc" },
        },
        whatsAppAuthorizations: {
          select: { id: true, phoneNumber: true, role: true, createdAt: true },
          orderBy: { createdAt: "asc" },
        },
        notificationSettings: {
          select: { eventType: true, enabled: true },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.expenseItemType.findMany({
      select: { id: true, name: true, isActive: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.apartmentTypeOption.findMany({
      select: { id: true, name: true, isActive: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.facadeOption.findMany({
      select: { id: true, name: true, isActive: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.currencyOption.findMany({
      select: { id: true, name: true, isActive: true, sortOrder: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  return (
    <AdminClient
      secret={resolvedSearchParams.secret!}
      expenseItems={expenseItems}
      apartmentTypes={apartmentTypes}
      facadeOptions={facadeOptions}
      currencyOptions={currencyOptions}
      companies={companies.map((c) => ({
        id: c.id,
        name: c.name,
        createdAt: c.createdAt.toISOString(),
        users: c.users,
        whatsAppNumbers: c.whatsAppAuthorizations.map((a) => ({
          id: a.id,
          phoneNumber: a.phoneNumber,
          role: a.role,
          createdAt: a.createdAt.toISOString(),
        })),
        notificationSettings: c.notificationSettings,
      }))}
    />
  );
}
