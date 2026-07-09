// Additive seed: creates "Yiğit İnşaat" company with projects, apartments, users,
// agents, and 200 realistic sales (customers, installments, collections,
// commission payments, extra works). Does not touch any other company's data.
//
// Run with: npx tsx prisma/seed-yigit-insaat.ts
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import bcrypt from "bcryptjs";

const adapter = new PrismaBetterSqlite3({
  url: process.env.DATABASE_URL ?? "file:./prisma/dev.db",
});
const prisma = new PrismaClient({ adapter });

const SEED_PASSWORD = "Deneme123!";
const COMPANY_NAME = "Yiğit İnşaat";
const TARGET_SALES = 200;

// ---------- small RNG helpers ----------
function randInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
function randFloat(min: number, max: number) {
  return Math.random() * (max - min) + min;
}
function pick<T>(arr: readonly T[]): T {
  return arr[randInt(0, arr.length - 1)];
}
function round2(n: number) {
  return Math.round(n * 100) / 100;
}
function weightedPick<T>(entries: [T, number][]): T {
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [value, weight] of entries) {
    if (r < weight) return value;
    r -= weight;
  }
  return entries[entries.length - 1][0];
}
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function addMonths(date: Date, months: number) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}
function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}
function randomDateBetween(start: Date, end: Date) {
  return new Date(start.getTime() + Math.random() * (end.getTime() - start.getTime()));
}
function monthsBetween(a: Date, b: Date) {
  return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
}

// ---------- name pools ----------
const TR_FIRST = ["Ahmet", "Mehmet", "Ayşe", "Fatma", "Mustafa", "Emine", "Ali", "Zeynep", "Hüseyin", "Hatice", "İbrahim", "Elif", "Hasan", "Merve", "Murat", "Selin", "Kemal", "Burcu", "Serkan", "Gül", "Yusuf", "Esra", "Emre", "Aslı", "Onur", "Derya"];
const TR_LAST = ["Yılmaz", "Kaya", "Demir", "Şahin", "Çelik", "Yıldız", "Aydın", "Öztürk", "Arslan", "Doğan", "Kılıç", "Aslan", "Çetin", "Koç", "Kurt", "Özdemir", "Polat", "Güneş", "Aksoy", "Bulut"];
const RU_FIRST = ["Dmitri", "Ivan", "Sergei", "Olga", "Natalia", "Andrei", "Elena", "Mikhail", "Irina", "Viktor", "Pavel", "Tatiana"];
const RU_LAST = ["Ivanov", "Petrov", "Smirnova", "Volkov", "Sokolova", "Popov", "Fedorova", "Morozov", "Novikova", "Kuznetsov", "Vasiliev", "Belova"];
const DE_FIRST = ["Hans", "Klaus", "Ingrid", "Stefan", "Petra", "Wolfgang", "Sabine", "Jürgen", "Monika", "Dieter", "Andreas", "Claudia"];
const DE_LAST = ["Müller", "Schmidt", "Schneider", "Fischer", "Weber", "Wagner", "Becker", "Hoffmann", "Schulz", "Richter", "Klein", "Wolf"];
const GB_FIRST = ["James", "Oliver", "Emily", "Charlotte", "William", "Sophie", "George", "Amelia", "Thomas", "Alice", "Henry", "Grace"];
const GB_LAST = ["Smith", "Jones", "Taylor", "Brown", "Wilson", "Evans", "Thomas", "Roberts", "Johnson", "Walker", "Robinson", "Wright"];
const UA_FIRST = ["Oleksandr", "Andriy", "Iryna", "Kateryna", "Bohdan", "Mariana", "Taras", "Olena", "Vitaliy", "Yulia", "Dmytro", "Nataliya"];
const UA_LAST = ["Shevchenko", "Kovalenko", "Bondarenko", "Tkachenko", "Kravchenko", "Melnyk", "Boyko", "Moroz", "Kravets", "Rudenko", "Polishchuk", "Savchenko"];

type Nationality = "TR" | "RU" | "DE" | "GB" | "UA";
const NATIONALITY_WEIGHTS: [Nationality, number][] = [
  ["TR", 45],
  ["RU", 20],
  ["DE", 15],
  ["GB", 12],
  ["UA", 8],
];
const NAME_POOLS: Record<Nationality, { first: string[]; last: string[] }> = {
  TR: { first: TR_FIRST, last: TR_LAST },
  RU: { first: RU_FIRST, last: RU_LAST },
  DE: { first: DE_FIRST, last: DE_LAST },
  GB: { first: GB_FIRST, last: GB_LAST },
  UA: { first: UA_FIRST, last: UA_LAST },
};

function randomCustomerName(): { name: string; nationality: Nationality } {
  const nationality = weightedPick(NATIONALITY_WEIGHTS);
  const pool = NAME_POOLS[nationality];
  return { name: `${pick(pool.first)} ${pick(pool.last)}`, nationality };
}

// ---------- currency helpers (exchangeRate = EUR value of 1 unit of original currency) ----------
const CURRENCY_WEIGHTS: [string, number][] = [
  ["EUR", 60],
  ["TRY", 22],
  ["USD", 9],
  ["GBP", 6],
  ["RUB", 3],
];
function approxEurRate(code: string, date: Date): number {
  if (code === "EUR") return 1;
  const year = date.getFullYear();
  if (code === "TRY") {
    const eurTry =
      year <= 2023 ? 21 :
      year === 2024 ? 33 :
      year === 2025 ? 40 :
      year === 2026 ? 45 :
      year === 2027 ? 52 :
      year === 2028 ? 58 :
      65;
    return round2((1 / eurTry) * 10000) / 10000;
  }
  if (code === "USD") return 0.92;
  if (code === "GBP") return 1.17;
  if (code === "RUB") return 0.0095;
  return 1;
}

function splitIntoChunks(totalEur: number, maxChunks: number, earliest: Date, latest: Date) {
  if (totalEur <= 0 || earliest >= latest) return [] as { amountEur: number; date: Date }[];
  const count = totalEur > 50000 ? randInt(2, maxChunks) : randInt(1, Math.min(2, maxChunks));
  const weights = Array.from({ length: count }, () => randFloat(0.5, 1.5));
  const weightSum = weights.reduce((s, w) => s + w, 0);
  const dates = Array.from({ length: count }, () => randomDateBetween(earliest, latest)).sort(
    (a, b) => a.getTime() - b.getTime()
  );
  let running = 0;
  const chunks = weights.map((w, i) => {
    const isLast = i === weights.length - 1;
    const amount = isLast ? round2(totalEur - running) : round2((w / weightSum) * totalEur);
    running += amount;
    return { amountEur: amount, date: dates[i] };
  });
  return chunks.filter((c) => c.amountEur > 0);
}

const ORIENTATIONS = ["Kuzey", "Güney", "Doğu", "Batı", "Kuzeydoğu", "Güneybatı"];
const TYPE_PRICE_BAND: Record<string, [number, number]> = {
  "1+1": [160000, 270000],
  "2+1": [230000, 390000],
  "3+1": [350000, 570000],
  "4+1": [500000, 820000],
};
const TYPES = Object.keys(TYPE_PRICE_BAND);
const TYPE_AREA: Record<string, [number, number]> = {
  "1+1": [55, 75],
  "2+1": [90, 120],
  "3+1": [120, 155],
  "4+1": [160, 210],
};

const PROJECT_DEFS = [
  { name: "Yiğit Vadi Evleri", description: "Şehir merkezine yakın, yeşil vadi manzaralı konut projesi.", unitCount: 65 },
  { name: "Yiğit Park Konutları", description: "Park içi yürüyüş yollarına sıfır, aile odaklı site.", unitCount: 65 },
  { name: "Yiğit Marina Rezidans", description: "Marina manzaralı, yüksek katlı prestij rezidansı.", unitCount: 65 },
  { name: "Yiğit Tepe Konakları", description: "Tepe üzerinde, geniş bahçeli müstakil blok konutları.", unitCount: 65 },
];

async function main() {
  const now = new Date();

  const existing = await prisma.company.findFirst({ where: { name: COMPANY_NAME } });
  if (existing) {
    throw new Error(
      `"${COMPANY_NAME}" adlı şirket zaten mevcut (${existing.id}). Tekrar veri oluşturmamak için işlem durduruldu.`
    );
  }

  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 10);

  // ---------- 1. company ----------
  const company = await prisma.company.create({ data: { name: COMPANY_NAME } });
  console.log(`Şirket oluşturuldu: ${company.name} (${company.id})`);

  // ---------- 2. users ----------
  const yonetici = await prisma.user.create({
    data: {
      companyId: company.id,
      name: "Yiğit Öztürk",
      email: "yonetici@yigitinsaat.com",
      passwordHash,
      role: "YONETICI",
    },
  });
  const finansUsers = await Promise.all(
    [
      { name: "Deniz Finans", email: "finans1@yigitinsaat.com" },
      { name: "Cem Finans", email: "finans2@yigitinsaat.com" },
    ].map((def) =>
      prisma.user.create({
        data: { companyId: company.id, name: def.name, email: def.email, passwordHash, role: "FINANS" },
      })
    )
  );
  const salesReps = await Promise.all(
    [
      { name: "Elif Satış", email: "satis1@yigitinsaat.com" },
      { name: "Barış Satış", email: "satis2@yigitinsaat.com" },
      { name: "Gizem Satış", email: "satis3@yigitinsaat.com" },
    ].map((def) =>
      prisma.user.create({
        data: { companyId: company.id, name: def.name, email: def.email, passwordHash, role: "SATIS" },
      })
    )
  );
  console.log(`+ ${1 + finansUsers.length + salesReps.length} kullanıcı (1 YONETICI, ${finansUsers.length} FINANS, ${salesReps.length} SATIS)`);

  // ---------- 3. agents ----------
  const agentDefs = [
    { name: "Kerem Aksoy", firmName: "Aksoy Gayrimenkul", phone: "0532 210 33 44", email: "kerem@aksoygayrimenkul.com", rate: 0.1 },
    { name: "Nazlı Yıldırım", firmName: "Yıldırım Emlak", phone: "0533 220 55 66", email: "nazli@yildirimemlak.com", rate: 0.12 },
    { name: "Serdar Koçak", firmName: "Koçak Gayrimenkul", phone: "0534 330 77 88", email: "serdar@kocakgayrimenkul.com", rate: 0.15 },
    { name: "Ebru Tan", firmName: "Tan Emlak Danışmanlık", phone: "0535 440 99 00", email: "ebru@tanemlak.com", rate: 0.18 },
  ];
  const agents = [];
  for (const def of agentDefs) {
    const agent = await prisma.agent.create({
      data: { companyId: company.id, name: def.name, firmName: def.firmName, phone: def.phone, email: def.email },
    });
    agents.push({ ...agent, rate: def.rate });
  }
  console.log(`+ ${agents.length} emlakçı`);

  // ---------- 4. projects + apartments ----------
  const allApartments: { id: string; projectId: string; type: string; unitNo: string }[] = [];
  for (const projectDef of PROJECT_DEFS) {
    const project = await prisma.project.create({
      data: { companyId: company.id, name: projectDef.name, description: projectDef.description },
    });

    const apartmentRows = [];
    for (let seq = 1; seq <= projectDef.unitCount; seq++) {
      const type = pick(TYPES);
      const [minArea, maxArea] = TYPE_AREA[type];
      apartmentRows.push({
        projectId: project.id,
        unitNo: `D${seq}`,
        floor: randInt(1, 14),
        type,
        orientation: pick(ORIENTATIONS),
        areaM2: round2(randFloat(minArea, maxArea)),
        status: "MUSAIT" as const,
      });
    }
    await prisma.apartment.createMany({ data: apartmentRows });
    console.log(`+ proje: ${project.name} (${apartmentRows.length} daire)`);

    const created = await prisma.apartment.findMany({ where: { projectId: project.id } });
    for (const a of created) allApartments.push({ id: a.id, projectId: a.projectId, type: a.type, unitNo: a.unitNo });
  }

  // ---------- 5. sales ----------
  const salePool = shuffle(allApartments).slice(0, TARGET_SALES);
  const customerCache: { id: string }[] = [];
  let salesCreated = 0;
  let cancelledBudget = Math.round(TARGET_SALES * 0.04);

  for (const apartment of salePool) {
    let customerId: string;
    if (customerCache.length > 3 && Math.random() < 0.1) {
      customerId = pick(customerCache).id;
    } else {
      const { name, nationality } = randomCustomerName();
      const customer = await prisma.customer.create({
        data: {
          companyId: company.id,
          name,
          nationality,
          phone:
            nationality === "TR"
              ? `05${randInt(30, 59)} ${randInt(100, 999)} ${randInt(10, 99)} ${randInt(10, 99)}`
              : `+${randInt(1, 99)} ${randInt(100000000, 999999999)}`,
          email: null,
          notes: null,
        },
      });
      customerCache.push({ id: customer.id });
      customerId = customer.id;
    }

    const [minPrice, maxPrice] = TYPE_PRICE_BAND[apartment.type] ?? [200000, 500000];
    const listPriceEur = round2(randFloat(minPrice, maxPrice));

    const hasAgent = Math.random() < 0.7;
    const agent = hasAgent ? pick(agents) : null;

    const companyDiscountEur = Math.random() < 0.6 ? round2(listPriceEur * randFloat(0, 0.04)) : 0;
    const agentCommissionDiscountEur = agent && Math.random() < 0.3 ? round2(listPriceEur * randFloat(0, 0.02)) : 0;

    const salePriceEur = round2(listPriceEur - companyDiscountEur - agentCommissionDiscountEur);
    const commissionRate = agent ? agent.rate : 0;
    const commissionAmountEur = agent ? round2(salePriceEur * commissionRate) : 0;
    const basePriceEur = round2(salePriceEur - commissionAmountEur);
    const extraWorksAmountEur = Math.random() < 0.2 ? round2(randFloat(5000, 35000)) : 0;

    const contractDate = randomDateBetween(new Date("2023-01-01"), new Date("2026-12-31"));
    const salesRep = Math.random() < 0.85 ? pick(salesReps) : null;

    const isCancelled = cancelledBudget > 0 && Math.random() < 0.05;
    if (isCancelled) cancelledBudget -= 1;

    const sale = await prisma.sale.create({
      data: {
        companyId: company.id,
        projectId: apartment.projectId,
        apartmentId: apartment.id,
        customerId,
        agentId: agent?.id,
        salesRepId: salesRep?.id,
        contractDate,
        listPriceEur,
        companyDiscountEur,
        agentCommissionDiscountEur,
        salePriceEur,
        commissionRate,
        commissionAmountEur,
        basePriceEur,
        extraWorksAmountEur,
        notes: Math.random() < 0.2 ? "Müşteri ile görüşüldü, ödeme planı üzerinde anlaşıldı." : null,
        status: isCancelled ? "IPTAL" : "AKTIF",
        createdById: pick(finansUsers).id,
      },
    });

    await prisma.apartment.update({
      where: { id: apartment.id },
      data: { status: isCancelled ? "MUSAIT" : "SATILDI" },
    });

    salesCreated += 1;
    if (isCancelled) continue; // no installments/collections for a cancelled sale

    // ---- installment plan: extends out toward 2029, regardless of contract year ----
    const target2029 = new Date(2029, randInt(0, 11), randInt(1, 28));
    const installmentCount = Math.max(6, monthsBetween(contractDate, target2029));
    const base = round2(salePriceEur / installmentCount);
    let runningInstallments = 0;
    const installmentRows = Array.from({ length: installmentCount }, (_, i) => {
      const isLast = i === installmentCount - 1;
      const amountEur = isLast ? round2(salePriceEur - runningInstallments) : base;
      runningInstallments += amountEur;
      return {
        saleId: sale.id,
        installmentNo: i + 1,
        dueDate: addMonths(contractDate, i + 1),
        amountEur,
      };
    });
    await prisma.installment.createMany({ data: installmentRows });

    // ---- collections: mix of fully paid / partially paid / overdue ----
    const collectionProfile = weightedPick<[number, number]>([
      [[1, 1], 26],
      [[0.6, 0.92], 26],
      [[0.2, 0.55], 26],
      [[0, 0.15], 14],
      [[0, 0], 8],
    ]);
    const targetFraction = randFloat(collectionProfile[0], collectionProfile[1]);
    const totalCollected = Math.min(salePriceEur, round2(salePriceEur * targetFraction));
    const collectionChunks = splitIntoChunks(totalCollected, 4, addDays(contractDate, 5), now);
    for (const chunk of collectionChunks) {
      const originalCurrency = weightedPick(CURRENCY_WEIGHTS);
      const exchangeRateType: "MERKEZ_BANKASI" | "MANUEL" =
        originalCurrency === "EUR" ? "MERKEZ_BANKASI" : Math.random() < 0.5 ? "MERKEZ_BANKASI" : "MANUEL";
      const rate = approxEurRate(originalCurrency, chunk.date);
      const originalAmount = originalCurrency === "EUR" ? chunk.amountEur : round2(chunk.amountEur / rate);
      await prisma.collection.create({
        data: {
          saleId: sale.id,
          collectionDate: chunk.date,
          amountEur: chunk.amountEur,
          originalAmount,
          originalCurrency,
          exchangeRateType,
          exchangeRate: originalCurrency === "EUR" ? null : rate,
          paymentMethod: Math.random() < 0.7 ? "BANKA" : "NAKIT",
          notes: null,
        },
      });
    }

    // ---- commission payments: some paid, some pending ----
    if (agent && commissionAmountEur > 0) {
      const commissionProfile = weightedPick<[number, number]>([
        [[1, 1], 38],
        [[0.3, 0.8], 35],
        [[0, 0], 27],
      ]);
      const commissionFraction = randFloat(commissionProfile[0], commissionProfile[1]);
      const totalCommissionPaid = round2(commissionAmountEur * commissionFraction);
      const commissionChunks = splitIntoChunks(totalCommissionPaid, 2, addDays(contractDate, 10), now);
      for (const chunk of commissionChunks) {
        await prisma.commissionPayment.create({
          data: {
            saleId: sale.id,
            agentId: agent.id,
            paymentDate: chunk.date,
            amountEur: chunk.amountEur,
            paymentMethod: Math.random() < 0.7 ? "BANKA" : "NAKIT",
            notes: null,
          },
        });
      }
    }

    // ---- extra works collections ----
    if (extraWorksAmountEur > 0) {
      const extraProfile = weightedPick<[number, number]>([
        [[1, 1], 35],
        [[0.3, 0.8], 35],
        [[0, 0], 30],
      ]);
      const extraFraction = randFloat(extraProfile[0], extraProfile[1]);
      const totalExtraCollected = round2(extraWorksAmountEur * extraFraction);
      const extraChunks = splitIntoChunks(totalExtraCollected, 2, addDays(contractDate, 15), now);
      for (const chunk of extraChunks) {
        await prisma.extraWorksCollection.create({
          data: {
            saleId: sale.id,
            collectionDate: chunk.date,
            amountEur: chunk.amountEur,
            originalAmount: chunk.amountEur,
            originalCurrency: "EUR",
            paymentMethod: Math.random() < 0.7 ? "BANKA" : "NAKIT",
            notes: null,
          },
        });
      }
    }
  }

  console.log(`+ ${salesCreated} satış (${customerCache.length} benzersiz müşteri)`);
  console.log("\nYiğit İnşaat seed tamamlandı.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
