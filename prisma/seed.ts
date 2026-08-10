import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import bcrypt from "bcryptjs";

const adapter = new PrismaBetterSqlite3({
  url: process.env.DATABASE_URL ?? "file:./prisma/dev.db",
});
const prisma = new PrismaClient({ adapter });

const SEED_PASSWORD = "Deneme123!";

// Default expense line-items (global catalog, see ExpenseItemType in schema).
// Seeded idempotently by unique name and never deleted on reseed — they are
// config, not sample data. Order here is the initial sortOrder.
const DEFAULT_EXPENSE_ITEMS = [
  "İskan harcı",
  "Tapu %4 harcı",
  "Döner sermaye ücreti",
  "Ekspertiz masrafı",
  "DAB masrafı",
  "Abonelikler",
  "Avukat hizmet ücreti",
];

async function seedExpenseItemTypes() {
  for (let i = 0; i < DEFAULT_EXPENSE_ITEMS.length; i++) {
    const name = DEFAULT_EXPENSE_ITEMS[i];
    await prisma.expenseItemType.upsert({
      where: { name },
      // Only set sortOrder on first insert; don't clobber an admin's reordering.
      create: { name, sortOrder: i },
      update: {},
    });
  }
}

// Default apartment (daire) types (global catalog, see ApartmentTypeOption).
// Same convention as expense items: seeded idempotently by unique name, config
// not sample data. Order here is the initial sortOrder.
const DEFAULT_APARTMENT_TYPES = [
  "Stüdyo",
  "1+1",
  "1.5+1",
  "2+1",
  "2+1 Dubleks",
  "3+1",
  "3+1 Dubleks",
  "4+1",
  "4+1 Dubleks",
  "5+1",
  "Penthouse",
];

async function seedApartmentTypeOptions() {
  for (let i = 0; i < DEFAULT_APARTMENT_TYPES.length; i++) {
    const name = DEFAULT_APARTMENT_TYPES[i];
    await prisma.apartmentTypeOption.upsert({
      where: { name },
      // Only set sortOrder on first insert; don't clobber an admin's reordering.
      create: { name, sortOrder: i },
      update: {},
    });
  }
}

// Default facade/orientation options (global catalog, see FacadeOption). Same
// convention as the other catalogs: seeded idempotently by unique name, config
// not sample data. Source for the Daire Kartı "Cephe" dropdown.
const DEFAULT_FACADE_OPTIONS = [
  "Kuzey",
  "Güney",
  "Doğu",
  "Batı",
  "Kuzey-Doğu",
  "Kuzey-Batı",
  "Güney-Doğu",
  "Güney-Batı",
];

async function seedFacadeOptions() {
  for (let i = 0; i < DEFAULT_FACADE_OPTIONS.length; i++) {
    const name = DEFAULT_FACADE_OPTIONS[i];
    await prisma.facadeOption.upsert({
      where: { name },
      // Only set sortOrder on first insert; don't clobber an admin's reordering.
      create: { name, sortOrder: i },
      update: {},
    });
  }
}

// Default currency options (global catalog, see CurrencyOption). Same convention
// as the other catalogs: seeded idempotently by unique code, config not sample
// data. Source for the Firma Kartı bank-account "Para birimi" dropdown.
const DEFAULT_CURRENCY_OPTIONS = ["TRY", "USD", "EUR", "GBP", "RUB"];

async function seedCurrencyOptions() {
  for (let i = 0; i < DEFAULT_CURRENCY_OPTIONS.length; i++) {
    const name = DEFAULT_CURRENCY_OPTIONS[i];
    await prisma.currencyOption.upsert({
      where: { name },
      // Only set sortOrder on first insert; don't clobber an admin's reordering.
      create: { name, sortOrder: i },
      update: {},
    });
  }
}

async function main() {
  await prisma.commissionPayment.deleteMany();
  await prisma.extraWorksCollection.deleteMany();
  await prisma.collection.deleteMany();
  await prisma.installment.deleteMany();
  await prisma.sale.deleteMany();
  await prisma.apartment.deleteMany();
  await prisma.agent.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.project.deleteMany();
  await prisma.user.deleteMany();
  await prisma.company.deleteMany();

  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 10);

  const company = await prisma.company.create({
    data: {
      name: "Örnek İnşaat A.Ş.",
    },
  });

  await prisma.user.create({
    data: {
      companyId: company.id,
      name: "Ahmet Yönetici",
      email: "yonetici@ornekinsaat.com",
      passwordHash,
      role: "YONETICI",
    },
  });

  await prisma.user.create({
    data: {
      companyId: company.id,
      name: "Ayşe Finans",
      email: "finans@ornekinsaat.com",
      passwordHash,
      role: "FINANS",
    },
  });

  await prisma.user.create({
    data: {
      companyId: company.id,
      name: "Mehmet Satış",
      email: "satis@ornekinsaat.com",
      passwordHash,
      role: "SATIS",
    },
  });

  const project = await prisma.project.create({
    data: {
      companyId: company.id,
      name: "Deniz Manzara Residence",
      description: "Deniz manzaralı, 5 katlı butik konut projesi.",
    },
  });

  await prisma.apartment.createMany({
    data: [
      {
        projectId: project.id,
        unitNo: "A1",
        floor: 1,
        type: "2+1",
        orientation: "Güney",
        areaM2: "95.5",
        status: "SATILDI",
      },
      {
        projectId: project.id,
        unitNo: "A2",
        floor: 1,
        type: "3+1",
        orientation: "Kuzey",
        areaM2: "125.0",
        status: "MUSAIT",
      },
      {
        projectId: project.id,
        unitNo: "A3",
        floor: 2,
        type: "2+1",
        orientation: "Doğu",
        areaM2: "95.5",
        status: "REZERVE",
      },
      {
        projectId: project.id,
        unitNo: "A4",
        floor: 2,
        type: "3+1",
        orientation: "Batı",
        areaM2: "125.0",
        status: "MUSAIT",
      },
      {
        projectId: project.id,
        unitNo: "A5",
        floor: 3,
        type: "4+1",
        orientation: "Güney",
        areaM2: "160.0",
        status: "MUSAIT",
      },
    ],
  });

  await prisma.agent.create({
    data: {
      companyId: company.id,
      name: "Emre Kaya",
      firmName: "Kaya Emlak",
      phone: "0532 111 22 33",
      email: "emre@kayaemlak.com",
    },
  });

  await prisma.agent.create({
    data: {
      companyId: company.id,
      name: "Selin Demir",
      firmName: "Demir Gayrimenkul",
      phone: "0533 444 55 66",
      email: "selin@demirgayrimenkul.com",
    },
  });

  await seedExpenseItemTypes();
  await seedApartmentTypeOptions();
  await seedFacadeOptions();
  await seedCurrencyOptions();

  console.log("Seed tamamlandı.");
  console.log(`Şirket: ${company.name}`);
  console.log("Kullanıcılar (şifre hepsi için aynı):");
  console.log("  yonetici@ornekinsaat.com (YONETICI)");
  console.log("  finans@ornekinsaat.com (FINANS)");
  console.log("  satis@ornekinsaat.com (SATIS)");
  console.log(`  Şifre: ${SEED_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
