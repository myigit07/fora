import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { provisionCompanyCatalogs } from "../src/lib/catalog-provisioning";

const connectionString = process.env.DATABASE_URL ?? "postgresql://localhost:5432/mfp";

// The seed wipes every table, so it refuses any DB that is not on this machine.
// The local .env points at the SHARED staging DB, which is deliberately NOT allowed
// (CLAUDE.md: db:seed is forbidden on staging). SEED_ALLOW_HOST=1 overrides it for
// a throwaway DB on another host (e.g. a docker service name).
const ALLOWED_SEED_HOSTS = ["localhost", "127.0.0.1", "::1"];

function seedTargetHost(url: string): string {
  try {
    const parsed = new URL(url);
    // node-postgres also accepts ?host=… (e.g. a socket dir), which takes precedence.
    return (parsed.searchParams.get("host") || parsed.hostname).replace(/^\[|\]$/g, "").toLowerCase();
  } catch {
    return "";
  }
}

function assertSeedPreconditions(): string {
  const host = seedTargetHost(connectionString);
  if (!ALLOWED_SEED_HOSTS.includes(host) && process.env.SEED_ALLOW_HOST !== "1") {
    throw new Error(
      `Seed reddedildi: hedef DB host'u "${host || "(çözülemedi)"}" izinli değil ` +
        `(izinli: ${ALLOWED_SEED_HOSTS.join(", ")}). Seed tüm tabloları siler; ` +
        "atılabilir bir DB'den eminsen SEED_ALLOW_HOST=1 ile çalıştır."
    );
  }
  const password = process.env.SEED_PASSWORD;
  if (!password || !password.trim()) {
    throw new Error("Seed reddedildi: SEED_PASSWORD ortam değişkeni boş veya tanımsız.");
  }
  return password;
}

// Runs before the client is created, so a refused run never touches the DB.
let SEED_PASSWORD: string;
try {
  SEED_PASSWORD = assertSeedPreconditions();
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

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

  // Catalogs are company-scoped — provision this company's starter set.
  await provisionCompanyCatalogs(prisma, company.id);

  console.log("Seed tamamlandı.");
  console.log(`Şirket: ${company.name}`);
  console.log("Kullanıcılar (şifre hepsi için SEED_PASSWORD):");
  console.log("  yonetici@ornekinsaat.com (YONETICI)");
  console.log("  finans@ornekinsaat.com (FINANS)");
  console.log("  satis@ornekinsaat.com (SATIS)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
