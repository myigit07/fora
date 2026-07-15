import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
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
  searchParams: Promise<{ secret?: string }>;
}) {
  const resolvedSearchParams = await searchParams;
  if (!isValidSecret(resolvedSearchParams.secret)) {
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
        select: { id: true, phoneNumber: true, role: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <AdminClient
      secret={resolvedSearchParams.secret!}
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
      }))}
    />
  );
}
