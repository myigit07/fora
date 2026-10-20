import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { hasAdminSession } from "@/lib/admin-session";
import { CompanyDetailClient } from "./company-detail-client";

export const dynamic = "force-dynamic";

const catalogSelectFields = {
  id: true,
  name: true,
  isActive: true,
  sortOrder: true,
} as const;

export default async function CompanyDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!(await hasAdminSession())) {
    redirect("/admin/login");
  }

  const { id } = await params;

  const company = await prisma.company.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      createdAt: true,
      users: {
        select: { id: true, name: true, email: true, role: true, isActive: true },
        orderBy: { name: "asc" },
      },
      whatsAppAuthorizations: {
        select: {
          id: true,
          phoneNumber: true,
          createdAt: true,
          user: { select: { id: true, name: true, role: true, isActive: true } },
        },
        orderBy: { createdAt: "asc" },
      },
      notificationSettings: {
        select: { eventType: true, enabled: true },
      },
    },
  });

  if (!company) {
    notFound();
  }

  const [
    expenseItems,
    apartmentTypes,
    facadeOptions,
    currencyOptions,
    apartmentFeatureOptions,
    siteFeatureOptions,
    storeFeatureOptions,
  ] = await Promise.all([
    prisma.expenseItemType.findMany({
      where: { companyId: id },
      select: catalogSelectFields,
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.apartmentTypeOption.findMany({
      where: { companyId: id },
      select: catalogSelectFields,
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.facadeOption.findMany({
      where: { companyId: id },
      select: catalogSelectFields,
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.currencyOption.findMany({
      where: { companyId: id },
      select: catalogSelectFields,
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.apartmentFeatureOption.findMany({
      where: { companyId: id },
      // This catalog also carries the optional Russian name (→ {esya_adi_ru}).
      select: { ...catalogSelectFields, nameRu: true, nameEn: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.siteFeatureOption.findMany({
      where: { companyId: id },
      // Carries the optional Russian name (→ {ozellik_adi_ru}).
      select: { ...catalogSelectFields, nameRu: true, nameEn: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.storeFeatureOption.findMany({
      where: { companyId: id },
      // Carries the optional Russian name (→ {ozellik_adi_ru}).
      select: { ...catalogSelectFields, nameRu: true, nameEn: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  return (
    <CompanyDetailClient
      company={{
        id: company.id,
        name: company.name,
        createdAt: company.createdAt.toISOString(),
        users: company.users,
        whatsAppNumbers: company.whatsAppAuthorizations.map((a) => ({
          id: a.id,
          phoneNumber: a.phoneNumber,
          user: a.user,
          createdAt: a.createdAt.toISOString(),
        })),
        notificationSettings: company.notificationSettings,
      }}
      expenseItems={expenseItems}
      apartmentTypes={apartmentTypes}
      facadeOptions={facadeOptions}
      currencyOptions={currencyOptions}
      apartmentFeatureOptions={apartmentFeatureOptions}
      siteFeatureOptions={siteFeatureOptions}
      storeFeatureOptions={storeFeatureOptions}
    />
  );
}
