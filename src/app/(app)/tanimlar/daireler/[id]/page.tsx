import { notFound, redirect } from "next/navigation";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { getPresignedDownloadUrl } from "@/lib/storage";
import { DaireKartiClient } from "./daire-karti-client";

export const dynamic = "force-dynamic";

// Presigning throws if R2 is unconfigured or the SDK errors — the card must
// still render (fields, notes) without the file, so failures degrade to null.
async function safePresign(key: string | null): Promise<string | null> {
  if (!key) return null;
  try {
    return await getPresignedDownloadUrl(key);
  } catch {
    return null;
  }
}

export default async function DaireKartiPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUserPage();
  if (user.role === "SATIS") {
    redirect("/musteri-fisi");
  }

  const { id } = await params;
  const [apartment, typeOptions, facadeOptions] = await Promise.all([
    prisma.apartment.findUnique({
      where: { id },
      include: {
        project: true,
        notes: { orderBy: { createdAt: "desc" } },
      },
    }),
    prisma.apartmentTypeOption.findMany({
      where: { isActive: true },
      select: { name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.facadeOption.findMany({
      where: { isActive: true },
      select: { name: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  if (!apartment || apartment.project.companyId !== user.companyId) {
    notFound();
  }

  const planUrl = await safePresign(apartment.planKey);

  return (
    <DaireKartiClient
      canEdit={user.role === "FINANS"}
      typeOptions={typeOptions.map((t) => t.name)}
      facadeOptions={facadeOptions.map((f) => f.name)}
      project={{
        id: apartment.project.id,
        name: apartment.project.name,
        ada: apartment.project.ada,
        parsel: apartment.project.parsel,
        address: apartment.project.address,
      }}
      apartment={{
        id: apartment.id,
        unitNo: apartment.unitNo,
        floor: apartment.floor,
        type: apartment.type,
        orientation: apartment.orientation,
        areaM2: Number(apartment.areaM2),
        netAreaM2: apartment.netAreaM2 !== null ? Number(apartment.netAreaM2) : null,
        bathroomCount: apartment.bathroomCount,
        balconyCount: apartment.balconyCount,
        listPriceEur:
          apartment.listPriceEur !== null ? Number(apartment.listPriceEur) : null,
        status: apartment.status,
        hasPlan: !!apartment.planKey,
      }}
      planUrl={planUrl}
      notes={apartment.notes.map((n) => ({
        id: n.id,
        content: n.content,
        createdAt: n.createdAt.toISOString(),
        createdByName: n.createdByName,
      }))}
    />
  );
}
