// F1 verification helper — creates a few manual Contract rows so the Satış
// Sözleşmeleri grouping and the Satış Kartı context strip can be eyeballed
// before F2 builds the real creation UI.
//
//   npx tsx scripts/f1-test-contracts.ts           # clean prior test contracts, then create 3 scenarios
//   npx tsx scripts/f1-test-contracts.ts --cleanup  # only detach + delete all contracts (fresh slate)
//
// Scenarios: (A) single-sale contract, (B) multi-sale single-buyer,
// (C) multi-sale multi-buyer. Since NO real contracts exist in F0/F1, cleanup
// safely wipes every contract for the chosen company.
//
// v2: buyers are a UNIFORM contract-level list (ContractCustomer) applied to every
// Sale in the contract — there are no per-apartment buyer subsets. Each wrapped
// Sale's customerId is mirrored to the contract's first buyer (the deprecated
// bridge). No SaleCustomer, no ContractPaymentEntry, no TEK_GIRIS.
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { reserveContractNumber } from "../src/lib/contract/contract-number";

const adapter = new PrismaBetterSqlite3({
  url: process.env.DATABASE_URL ?? "file:./prisma/dev.db",
});
const prisma = new PrismaClient({ adapter });

async function cleanup(companyId: string) {
  await prisma.sale.updateMany({
    where: { companyId, contractId: { not: null } },
    data: { contractId: null },
  });
  await prisma.contractCustomer.deleteMany({
    where: { contract: { companyId } },
  });
  await prisma.contract.deleteMany({ where: { companyId } });
  await prisma.contractCounter.deleteMany({ where: { companyId } });
  console.log("  ↳ önceki sözleşme test verisi temizlendi.");
}

async function createContract(
  companyId: string,
  saleIds: string[],
  buyerIds: string[],
): Promise<string> {
  return prisma.$transaction(async (tx) => {
    const { contractNumber } = await reserveContractNumber(tx, companyId);
    const contract = await tx.contract.create({
      data: {
        companyId,
        contractNumber,
        contractDate: new Date(),
        customers: {
          create: buyerIds.map((customerId, i) => ({ customerId, sortOrder: i })),
        },
      },
    });
    // v2 uniform-buyer bridge: attach the sales AND mirror the contract's first
    // buyer onto every Sale.customerId (no per-apartment primary anymore).
    await tx.sale.updateMany({
      where: { id: { in: saleIds }, companyId },
      data: { contractId: contract.id, customerId: buyerIds[0] },
    });
    return contractNumber;
  });
}

async function main() {
  const cleanupOnly = process.argv.includes("--cleanup");

  // Pick the company with the most AKTIF sales to test against.
  const company = await prisma.company.findFirst({
    orderBy: { sales: { _count: "desc" } },
    select: { id: true, name: true },
  });
  if (!company) throw new Error("Hiç firma bulunamadı.");
  console.log(`Firma: ${company.name} (${company.id})`);

  await cleanup(company.id);
  if (cleanupOnly) {
    console.log("Yalnızca temizlik istendi — çıkılıyor.");
    return;
  }

  const sales = await prisma.sale.findMany({
    where: { companyId: company.id, status: "AKTIF", contractId: null },
    orderBy: { contractDate: "desc" },
    take: 5,
    select: {
      id: true,
      customerId: true,
      apartment: { select: { unitNo: true } },
      project: { select: { name: true } },
    },
  });
  if (sales.length < 5) {
    throw new Error(
      `En az 5 AKTIF/sözleşmesiz satış gerekli, ${sales.length} bulundu.`,
    );
  }

  // Guarantee a distinct second buyer for scenario C.
  const extraCustomer = await prisma.customer.findFirst({
    where: {
      companyId: company.id,
      id: { notIn: [sales[3].customerId, sales[4].customerId] },
    },
    select: { id: true, name: true },
  });
  const buyerC = new Set<string>([sales[3].customerId, sales[4].customerId]);
  if (buyerC.size < 2 && extraCustomer) buyerC.add(extraCustomer.id);

  const numA = await createContract(company.id, [sales[0].id], [sales[0].customerId]);
  const numB = await createContract(
    company.id,
    [sales[1].id, sales[2].id],
    [sales[1].customerId],
  );
  const numC = await createContract(
    company.id,
    [sales[3].id, sales[4].id],
    [...buyerC],
  );

  const url = (id: string) => `/satislar/${id}`;
  console.log("\nOluşturulan test sözleşmeleri:");
  console.log(`  A) Tek daire  — ${numA}  → ${url(sales[0].id)}`);
  console.log(
    `  B) Çok daire, tek alıcı — ${numB}  → ${url(sales[1].id)} , ${url(sales[2].id)}`,
  );
  console.log(
    `  C) Çok daire, çok alıcı — ${numC}  → ${url(sales[3].id)} , ${url(sales[4].id)}`,
  );
  console.log("\n/satislar sayfasında gruplamayı ve Satış Kartı şeridini kontrol edin.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
