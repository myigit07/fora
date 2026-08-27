import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, Landmark, Users } from "lucide-react";
import { requireUserPage } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { Money } from "@/components/ui/money";
import { Badge } from "@/components/ui/badge";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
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
  params: Promise<{ agentId: string }>;
}) {
  const user = await requireUserPage();
  const { agentId } = await params;

  const agent = await prisma.agent.findUnique({
    where: { id: agentId },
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
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />

      <div className="relative z-10 text-sm text-muted-foreground">
        <Link href="/raporlar" className="hover:underline">
          Raporlar
        </Link>
        {" / "}
        <span className="text-foreground">{agent.name}</span>
      </div>

      <FadeIn className="relative z-10 flex items-center gap-3">
        <div className="icon-chip">
          <Users className="h-4.5 w-4.5 text-muted-foreground" />
        </div>
        <div>
          <h1 className="font-heading text-xl font-semibold tracking-[-0.017em] text-foreground sm:text-2xl">
            {agent.name}
          </h1>
          {agent.firmName && (
            <p className="text-sm text-muted-foreground">{agent.firmName}</p>
          )}
        </div>
      </FadeIn>

      <div className="relative z-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="card-surface flex items-center gap-3 p-4">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
            <Building2 className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Satış Adedi</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">{sales.length}</p>
          </div>
        </div>
        <div className="card-surface flex items-center gap-3 p-4">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
            <Landmark className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Toplam Satış</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
              <Money value={totalSales} />
            </p>
          </div>
        </div>
        <div className="card-surface flex items-center gap-3 p-4">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent-foreground">
            <Users className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Toplam Komisyon</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
              <Money value={totalCommission} />
            </p>
          </div>
        </div>
      </div>

      <div className="card-surface p-4">
        <h2 className="mb-3 text-sm font-semibold text-foreground">Satışlar</h2>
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
                  Bu acenteye ait satış yok.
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
                  <TableCell><Money value={s.salePriceEur.toString()} /></TableCell>
                  <TableCell><Money value={commission} /></TableCell>
                  <TableCell>
                    <Badge variant={fullyPaid ? "success" : "warning"}>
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
