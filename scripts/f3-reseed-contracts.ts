// F3 reseed — replace the legacy null-contract test sales with fresh, properly
// Contract-wrapped test sales (v2 model). This is TEST/PLACEHOLDER data only (the
// user confirmed all current data — local and live — is disposable), run once to
// unblock dropping the deprecated Sale.customerId column.
//
//   npx tsx scripts/f3-reseed-contracts.ts            # delete null-contract sales, regenerate wrapped
//   npx tsx scripts/f3-reseed-contracts.ts --dry-run  # report what WOULD change, no writes
//
// What it does, per company that has null-contract sales:
//   1. Deletes every Sale with contractId = null (dependents cascade: installments,
//      collections, extra-works, commission payments, expense items, generated docs)
//      and frees their apartments back to MUSAIT.
//   2. Regenerates an equivalent volume of NEW sales, each wrapped in a real
//      Contract (+ gap-free contractNumber), reusing the company's existing
//      customers/apartments/agents/users so names/addresses/amounts stay realistic.
//      Shapes are a deliberate MIX: single-apartment single-buyer (the norm),
//      multi-apartment single-buyer, multi-apartment multi-buyer, and multi-buyer
//      single-apartment — so every read/entry path has coverage. All contracts use
//      DAIRE_BAZLI payment mode (per-Sale installments), matching the wrapped norm.
//
// Buyers are the UNIFORM contract-level list (ContractCustomer); each Sale's
// deprecated customerId is still mirrored to the first buyer (the Faz-3 bridge is
// removed in a later step, after this reseed).
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { reserveContractNumber } from "../src/lib/contract/contract-number";
import { planContract, type PlanContractInput } from "../src/lib/contract/plan";
import { createContractSalesReps } from "../src/lib/contract/sales-reps";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL ?? "postgresql://localhost:5432/mfp",
});
const prisma = new PrismaClient({ adapter });

const DRY_RUN = process.argv.includes("--dry-run");

// ── helpers ──────────────────────────────────────────────────────────────────

function addMonths(base: Date, months: number): Date {
  const d = new Date(base);
  d.setMonth(d.getMonth() + months);
  return d;
}
function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// A 12-month equal installment plan; the final row absorbs the rounding remainder.
function buildInstallments(
  salePrice: number,
  contractDate: Date,
  count = 12,
): { dueDate: Date; amountEur: number }[] {
  const per = round2(salePrice / count);
  const rows: { dueDate: Date; amountEur: number }[] = [];
  let acc = 0;
  for (let i = 0; i < count; i++) {
    const isLast = i === count - 1;
    const amount = isLast ? round2(salePrice - acc) : per;
    acc += amount;
    rows.push({ dueDate: addMonths(contractDate, i + 1), amountEur: amount });
  }
  return rows;
}

// Contract "shape" schedule keyed by a running index → realistic MIX.
function shapeFor(ci: number): { daires: number; buyers: number } {
  const m = ci % 11;
  if (m === 0) return { daires: 2, buyers: 1 }; // multi-apartment, single buyer
  if (m === 3) return { daires: 2, buyers: 2 }; // multi-apartment, multi buyer
  if (m === 6) return { daires: 3, buyers: 1 }; // 3-apartment, single buyer
  if (m === 9) return { daires: 1, buyers: 2 }; // single apartment, multi buyer
  return { daires: 1, buyers: 1 }; // the common case
}

const COMMISSION_CHANNEL = "ACENTE_ILE" as const;
const DIRECT_CHANNEL = "FIRMA_DIREKT" as const;

type CompanyResult = {
  name: string;
  deletedSales: number;
  freedApartments: number;
  createdContracts: number;
  createdSales: number;
  singleBuyerSingleDaire: number;
  multiDaireSingleBuyer: number;
  multiBuyer: number;
  agencyContracts: number;
};

async function reseedCompany(companyId: string, companyName: string): Promise<CompanyResult> {
  const res: CompanyResult = {
    name: companyName,
    deletedSales: 0,
    freedApartments: 0,
    createdContracts: 0,
    createdSales: 0,
    singleBuyerSingleDaire: 0,
    multiDaireSingleBuyer: 0,
    multiBuyer: 0,
    agencyContracts: 0,
  };

  // 1) Collect the legacy null-contract sales + the apartments they hold.
  const nullSales = await prisma.sale.findMany({
    where: { companyId, contractId: null },
    select: { id: true, apartmentId: true },
  });
  res.deletedSales = nullSales.length;
  const freedApartmentIds = [...new Set(nullSales.map((s) => s.apartmentId))];

  if (DRY_RUN) {
    // Simulate the post-delete available-apartment pool for a realistic preview.
    const musaitNow = await prisma.apartment.count({
      where: { project: { companyId }, status: "MUSAIT" },
    });
    res.freedApartments = freedApartmentIds.length;
    res.createdSales = Math.min(res.deletedSales, musaitNow + freedApartmentIds.length);
    return res;
  }

  // 2) Delete the sales (dependents cascade via onDelete: Cascade) and free the
  //    apartments back to MUSAIT (only those the deleted sales held).
  await prisma.sale.deleteMany({ where: { companyId, contractId: null } });
  const freed = await prisma.apartment.updateMany({
    where: { id: { in: freedApartmentIds }, project: { companyId } },
    data: { status: "MUSAIT" },
  });
  res.freedApartments = freed.count;

  // 3) Gather the pools for regeneration.
  const [apartments, customers, agents, users, salesContacts] = await Promise.all([
    prisma.apartment.findMany({
      where: { project: { companyId }, status: "MUSAIT" },
      select: { id: true, projectId: true, floor: true, listPriceEur: true },
      orderBy: [{ projectId: "asc" }, { unitNo: "asc" }],
    }),
    prisma.customer.findMany({
      where: { companyId },
      select: { id: true },
      orderBy: { name: "asc" },
    }),
    prisma.agent.findMany({ where: { companyId }, select: { id: true }, orderBy: { name: "asc" } }),
    prisma.user.findMany({
      where: { companyId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.companySalesContact.findMany({ where: { companyId }, select: { userId: true } }),
  ]);

  if (customers.length === 0 || apartments.length === 0 || users.length === 0) {
    console.log(`  ⚠ ${companyName}: yeniden üretim için müşteri/daire/kullanıcı yok — atlanıyor.`);
    return res;
  }

  const authorityIds = salesContacts.map((c) => c.userId);
  const pickUser = (i: number): string => users[i % users.length].id;
  const pickAuthority = (i: number): string =>
    authorityIds.length ? authorityIds[i % authorityIds.length] : pickUser(i);
  const pickAgent = (i: number) => (agents.length ? agents[i % agents.length].id : null);

  // Recreate ~the same volume of sales as we deleted, capped by available apts.
  const target = Math.min(res.deletedSales, apartments.length);
  const baseDate = new Date(); // today; contracts fan out into the past for realism.

  let aptIdx = 0; // next apartment to consume
  let custIdx = 0; // rolling buyer cursor
  let ci = 0; // running contract index (drives shape + channel + dates)

  while (aptIdx < target) {
    let shape = shapeFor(ci);
    // Clamp the daire count to what's left within the target window.
    const remaining = target - aptIdx;
    const daireCount = Math.min(shape.daires, remaining);
    shape = { ...shape, daires: daireCount };

    // Buyers — distinct, cycled from the customer pool.
    const buyerIds: string[] = [];
    for (let b = 0; b < shape.buyers; b++) {
      const id = customers[(custIdx + b) % customers.length].id;
      if (!buyerIds.includes(id)) buyerIds.push(id);
    }
    // Guarantee ≥1 buyer (customers guaranteed non-empty above).
    if (buyerIds.length === 0) buyerIds.push(customers[custIdx % customers.length].id);
    custIdx += shape.buyers;

    const isAgency = ci % 3 === 0 && agents.length > 0;
    const channel = isAgency ? COMMISSION_CHANNEL : DIRECT_CHANNEL;
    const contractDate = addDays(baseDate, -(ci * 3)); // ~3-day steps into the past

    // Assemble this contract's daires from the apartment pool.
    const daireApts = apartments.slice(aptIdx, aptIdx + shape.daires);
    aptIdx += shape.daires;

    const planInput: PlanContractInput = {
      salesChannel: channel,
      paymentEntryMode: "DAIRE_BAZLI",
      sharedInstallments: [],
      negotiatedCommissionTotalEur: null,
      daires: daireApts.map((a, i) => {
        const listPrice = a.listPriceEur != null ? Number(a.listPriceEur) : 90000 + a.floor * 5000 + i * 2500;
        // Fiyat modeli: satış = liste (indirimsiz), acenteli satışta komisyon
        // eski varsayılan %15 — artık manuel girdi olarak plana verilir.
        return {
          key: String(i),
          listPriceGrossEur: listPrice,
          listPriceNetEur: 0,
          listPriceNetManual: false,
          salePriceEur: listPrice,
          commissionAmountEur: isAgency ? listPrice * 0.15 : 0,
          installments: buildInstallments(listPrice, contractDate),
        };
      }),
    };
    const plan = planContract(planInput);

    await prisma.$transaction(async (tx) => {
      const { contractNumber } = await reserveContractNumber(tx, companyId, contractDate);
      const contract = await tx.contract.create({
        data: {
          companyId,
          contractNumber,
          contractDate,
          paymentEntryMode: "DAIRE_BAZLI",
          customers: {
            create: buyerIds.map((customerId, i) => ({
              customerId,
              sortOrder: i,
              // Multi-buyer → even split shown; single buyer → 100 implied (left null).
              ownershipPercent: buyerIds.length > 1 ? round2(100 / buyerIds.length) : null,
            })),
          },
        },
      });

      // Satış temsilcileri Sözleşme seviyesinde (İlk + Güncel kopyası + ADDED tarihçe).
      const rep = users.find((u) => u.id === pickUser(ci + 1))!;
      await createContractSalesReps(tx, contract.id, [rep], { id: rep.id, name: rep.name });

      for (let i = 0; i < plan.daires.length; i++) {
        const pd = plan.daires[i];
        const src = daireApts[i];
        await tx.sale.create({
          data: {
            companyId,
            contractId: contract.id,
            projectId: src.projectId,
            apartmentId: src.id,
            agentId: isAgency ? pickAgent(ci) : null,
            companyAuthorityId: pickAuthority(ci),
            salesChannel: channel,
            contractDate,
            listPriceGrossEur: planInput.daires[i].listPriceGrossEur,
            listPriceNetEur: pd.listPriceNetEur,
            salePriceEur: pd.salePriceEur,
            commissionAmountEur: pd.commissionAmountEur,
            commissionSource: pd.commissionSource,
            extraWorksAmountEur: 0,
            apartmentFeatures: [],
            createdById: pickUser(ci),
            installments: {
              create: pd.installments.map((inst) => ({
                installmentNo: inst.installmentNo,
                dueDate: inst.dueDate,
                amountEur: inst.amountEur,
              })),
            },
          },
        });
        await tx.apartment.update({ where: { id: src.id }, data: { status: "SATILDI" } });
      }
    });

    // Tally the mix.
    res.createdContracts += 1;
    res.createdSales += shape.daires;
    if (isAgency) res.agencyContracts += 1;
    if (buyerIds.length > 1) res.multiBuyer += 1;
    else if (shape.daires > 1) res.multiDaireSingleBuyer += 1;
    else res.singleBuyerSingleDaire += 1;

    ci += 1;
  }

  return res;
}

async function main() {
  const companies = await prisma.company.findMany({ select: { id: true, name: true } });
  const results: CompanyResult[] = [];
  for (const c of companies) {
    const nullCount = await prisma.sale.count({ where: { companyId: c.id, contractId: null } });
    if (nullCount === 0) continue;
    console.log(`\n▶ ${c.name} (${c.id}) — ${nullCount} null-contract satış${DRY_RUN ? " [DRY-RUN]" : ""}`);
    const r = await reseedCompany(c.id, c.name);
    results.push(r);
    console.log(
      `  silinen=${r.deletedSales} boşalan daire=${r.freedApartments} → ` +
        `sözleşme=${r.createdContracts} satış=${r.createdSales} ` +
        `(tekli-tek=${r.singleBuyerSingleDaire}, çok-daire-tek-alıcı=${r.multiDaireSingleBuyer}, ` +
        `çok-alıcı=${r.multiBuyer}, acenteli=${r.agencyContracts})`,
    );
  }

  console.log("\n════════ ÖZET ════════");
  for (const r of results) {
    console.log(
      `${r.name}: -${r.deletedSales} eski satış / +${r.createdSales} yeni satış (${r.createdContracts} sözleşme)`,
    );
  }
  if (DRY_RUN) console.log("\n(DRY-RUN — hiçbir şey yazılmadı.)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
