import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getCompanyMapEntries } from "@/lib/whatsapp-ai";
import { AdminClient } from "./admin-client";

export const dynamic = "force-dynamic";

function isValidSecret(provided: string | undefined) {
  const expected = process.env.ADMIN_SECRET;
  if (!expected || !provided || provided.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: { secret?: string };
}) {
  if (!isValidSecret(searchParams.secret)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
        <p className="text-sm text-muted-foreground">404 — Bu sayfa bulunamadı.</p>
      </div>
    );
  }

  const companies = await prisma.company.findMany({
    select: {
      id: true,
      name: true,
      createdAt: true,
      users: {
        select: { id: true, name: true, email: true, role: true, isActive: true },
        orderBy: { name: "asc" },
      },
      whatsAppAuthorizations: {
        select: { id: true, phoneNumber: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const companyNameById = new Map(companies.map((c) => [c.id, c.name]));
  const existingPhones = new Set(
    companies.flatMap((c) => c.whatsAppAuthorizations.map((a) => a.phoneNumber))
  );
  const pendingImport = getCompanyMapEntries()
    .filter((entry) => !existingPhones.has(entry.phone))
    .map((entry) => ({
      phone: entry.phone,
      companyId: entry.companyId,
      companyName: companyNameById.get(entry.companyId) ?? null,
    }));

  return (
    <AdminClient
      secret={searchParams.secret!}
      companies={companies.map((c) => ({
        id: c.id,
        name: c.name,
        createdAt: c.createdAt.toISOString(),
        users: c.users,
        whatsAppNumbers: c.whatsAppAuthorizations.map((a) => ({
          id: a.id,
          phoneNumber: a.phoneNumber,
          createdAt: a.createdAt.toISOString(),
        })),
      }))}
      pendingImport={pendingImport}
    />
  );
}
