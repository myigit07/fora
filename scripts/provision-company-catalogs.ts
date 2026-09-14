import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { provisionCompanyCatalogs } from "../src/lib/catalog-provisioning";

// Idempotent backfill: ensures every existing company has the four default
// config catalogs. Safe to re-run — provisionCompanyCatalogs upserts by
// [companyId, name], so it never creates duplicates or clobbers admin edits.
// The schema migration (20260812150000_scope_catalogs_to_company) already
// fanned the pre-existing global rows out per company; this script is a safety
// net / manual backfill (e.g. after restoring a DB or importing companies).
//
// Run: npx tsx scripts/provision-company-catalogs.ts

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL ?? "postgresql://localhost:5432/mfp",
});
const prisma = new PrismaClient({ adapter });

async function main() {
  const companies = await prisma.company.findMany({ select: { id: true, name: true } });
  console.log(`${companies.length} şirket bulundu.`);
  for (const company of companies) {
    await provisionCompanyCatalogs(prisma, company.id);
    console.log(`  ✓ ${company.name}`);
  }
  console.log("Katalog provizyonu tamamlandı (idempotent).");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
