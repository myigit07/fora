import { notFound, redirect } from "next/navigation";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { getPresignedDownloadUrl } from "@/lib/storage";
import { MusteriKartiClient } from "./musteri-karti-client";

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

export default async function MusteriKartiPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUserPage();
  if (user.role === "SATIS") {
    redirect("/musteri-fisi");
  }

  const { id } = await params;
  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      notes: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!customer || customer.companyId !== user.companyId) {
    notFound();
  }

  const [photoUrl, passportUrl] = await Promise.all([
    safePresign(customer.photoKey),
    safePresign(customer.passportPdfKey),
  ]);

  return (
    <MusteriKartiClient
      canEdit={user.role === "FINANS"}
      customer={{
        id: customer.id,
        name: customer.name,
        nationality: customer.nationality,
        dateOfBirth: customer.dateOfBirth ? customer.dateOfBirth.toISOString() : null,
        motherName: customer.motherName,
        fatherName: customer.fatherName,
        passportNo: customer.passportNo,
        passportCountry: customer.passportCountry,
        address: customer.address,
        phone: customer.phone,
        email: customer.email,
        hasPhoto: !!customer.photoKey,
        hasPassportPdf: !!customer.passportPdfKey,
      }}
      photoUrl={photoUrl}
      passportUrl={passportUrl}
      notes={customer.notes.map((n) => ({
        id: n.id,
        content: n.content,
        createdAt: n.createdAt.toISOString(),
        createdByName: n.createdByName,
      }))}
    />
  );
}
