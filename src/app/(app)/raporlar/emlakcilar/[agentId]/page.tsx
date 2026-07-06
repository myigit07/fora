import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { formatEUR } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const dynamic = "force-dynamic";

export default async function AgentDrilldownPage({
  params,
}: {
  params: { agentId: string };
}) {
  const user = await requireUser();

  const agent = await prisma.agent.findUnique({
    where: { id: params.agentId },
  });
  if (!agent || agent.companyId !== user.companyId) {
    notFound();
  }

  const sales = await prisma.sale.findMany({
    where: { agentId: agent.id, status: "AKTIF" },
    select: {
      id: true,
      contractDate: true,
      salePriceEur: true,
      commissionAmountEur: true,
      project: { select: { name: true } },
      apartment: { select: { unitNo: true, type: true } },
      customer: { select: { name: true } },
      commissionPayments: { select: { amountEur: true } },
    },
    orderBy: { contractDate: "desc" },
  });

  const totalSales = sales.reduce((sum, s) => sum + Number(s.salePriceEur), 0);
  const totalCommission = sales.reduce(
    (sum, s) => sum + Number(s.commissionAmountEur),
    0
  );

  return (
    <div className="space-y-4">
      <div className="text-sm text-muted-foreground">
        <Link href="/raporlar" className="hover:underline">
          Raporlar
        </Link>
        {" / "}
        <span className="text-foreground">{agent.name}</span>
      </div>

      <div>
        <h1 className="text-lg font-semibold text-gradient-primary">{agent.name}</h1>
        {agent.firmName && (
          <p className="text-sm text-muted-foreground">{agent.firmName}</p>
        )}
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="card-surface p-4">
          <p className="text-xs text-muted-foreground">Satış Adedi</p>
          <p className="mt-1 text-lg font-semibold text-primary">{sales.length}</p>
        </div>
        <div className="card-surface p-4">
          <p className="text-xs text-muted-foreground">Toplam Satış</p>
          <p className="mt-1 text-lg font-semibold text-primary">
            {formatEUR(totalSales)}
          </p>
        </div>
        <div className="card-surface p-4">
          <p className="text-xs text-muted-foreground">Toplam Komisyon</p>
          <p className="mt-1 text-lg font-semibold text-primary">
            {formatEUR(totalCommission)}
          </p>
        </div>
      </div>

      <div className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-primary">Satışlar</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Proje</TableHead>
              <TableHead>Daire</TableHead>
              <TableHead>Müşteri</TableHead>
              <TableHead>Sözleşme Tarihi</TableHead>
              <TableHead>Satış Fiyatı</TableHead>
              <TableHead>Komisyon</TableHead>
              <TableHead>Komisyon Durumu</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sales.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted-foreground">
                  Bu emlakçıya ait satış yok.
                </TableCell>
              </TableRow>
            )}
            {sales.map((s) => {
              const paid = s.commissionPayments.reduce(
                (sum, p) => sum + Number(p.amountEur),
                0
              );
              const commission = Number(s.commissionAmountEur);
              const fullyPaid = commission > 0 && paid >= commission - 0.01;
              return (
                <TableRow key={s.id}>
                  <TableCell>
                    <Link
                      href={`/satislar/${s.id}`}
                      className="text-primary hover:underline"
                    >
                      {s.project.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {s.apartment.unitNo} · {s.apartment.type}
                  </TableCell>
                  <TableCell>{s.customer.name}</TableCell>
                  <TableCell>
                    {s.contractDate.toLocaleDateString("tr-TR")}
                  </TableCell>
                  <TableCell>{formatEUR(s.salePriceEur.toString())}</TableCell>
                  <TableCell>{formatEUR(commission)}</TableCell>
                  <TableCell>
                    <Badge variant={fullyPaid ? "default" : "secondary"}>
                      {fullyPaid ? "Ödendi" : "Kısmi/Bekliyor"}
                    </Badge>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
