import { notFound } from "next/navigation";
import Link from "next/link";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { SaleCard } from "./sale-card";

export const dynamic = "force-dynamic";

// Satış Kartı — the PER-APARTMENT detail page. Reached from a multi-apartment
// contract's apartment row (a single-apartment contract shows this content inline
// on its Sözleşme Kartı instead). Contract-level concerns live on the parent
// Sözleşme Kartı; this page is a thin wrapper: a "part of Sözleşme {no}"
// breadcrumb back to the contract + the shared SaleCard body.
export default async function SatisDetayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUserPage();
  const { id } = await params;

  const sale = await prisma.sale.findUnique({
    where: { id },
    select: {
      id: true,
      companyId: true,
      contractId: true,
      apartment: { select: { unitNo: true } },
    },
  });
  if (!sale || sale.companyId !== user.companyId) {
    notFound();
  }

  // Breadcrumb context: the parent Sözleşme + this apartment's position in it.
  const contract = sale.contractId
    ? await prisma.contract.findFirst({
        where: { id: sale.contractId, companyId: user.companyId },
        select: {
          id: true,
          contractNumber: true,
          sales: { orderBy: { createdAt: "asc" }, select: { id: true } },
        },
      })
    : null;
  const daireIndex = contract ? contract.sales.findIndex((s) => s.id === id) + 1 : 0;
  const daireCount = contract?.sales.length ?? 0;

  return (
    <div className="relative space-y-4">
      <div className="relative z-10 text-sm text-muted-foreground">
        {contract ? (
          <>
            <Link href="/satislar" className="hover:underline">
              Satış Sözleşmeleri
            </Link>
            {" / "}
            <Link href={`/sozlesmeler/${contract.id}`} className="hover:underline">
              Sözleşme {contract.contractNumber}
            </Link>
            {" / "}
            <span className="text-foreground">
              Daire {daireIndex}/{daireCount} · {sale.apartment.unitNo}
            </span>
          </>
        ) : (
          <>
            <Link href="/satislar" className="hover:underline">
              Satış Sözleşmeleri
            </Link>
            {" / "}
            <span className="text-foreground">Daire {sale.apartment.unitNo}</span>
          </>
        )}
      </div>

      <div className="relative z-10">
        <SaleCard saleId={id} />
      </div>
    </div>
  );
}
