// Standalone, production-safe seed for "Yiğit İnşaat" — adds sales under the
// company found by NAME (never a hardcoded id), so this can be run as-is via
// `railway ssh` then `npx tsx scripts/seed-yigit.ts` (or locally).
//
// Safety rules this script follows, unlike prisma/seed-yigit-insaat.ts (which
// is a local/dev-only fixture generator):
//   - Never creates User rows. This would mean baking a known password into a
//     script that runs against production — a real credential risk. It only
//     ever reuses whichever users already exist for the company.
//   - Never deletes or overwrites anything. Existing companies, projects,
//     apartments, agents, users, sales are left untouched; this only adds
//     new customers/apartments(if inventory is short)/sales/installments/
//     collections/commission payments/extra works, plus the small fixed
//     lists of extra projects/agents below.
//   - Requires the company and at least one user to already exist (via
//     /setup or the admin panel). The only project/agent names it will ever
//     create are EXTRA_PROJECT_DEFS / EXTRA_AGENT_DEFS below — each is
//     looked up by name first, so re-running never duplicates them. It will
//     not invent any other arbitrary projects or agents.
//
// Run with: npx tsx scripts/seed-yigit.ts
// Optional env overrides: YIGIT_SALES_COUNT (default 200)
//
// IMPORTANT for production (Railway): `railway run <cmd>` executes <cmd> on
// YOUR machine with the linked environment's variables injected — it does
// NOT run inside the deployed container. If DATABASE_URL points at a volume
// path that only exists inside the container (e.g. /app/data/dev.db),
// `railway run` will fail to open it locally. To seed the real production
// database, get a shell inside the running container first — `railway ssh`
// (or the "Shell" tab in the Railway dashboard) — and run this script there.
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

function assertDatabasePathIsReachable(databaseUrl: string) {
  if (!databaseUrl.startsWith("file:")) return; // not sqlite (e.g. a future postgresql:// URL)
  const filePath = databaseUrl.slice("file:".length);
  const resolved = path.isAbsolute(filePath) ? filePath : path.resolve(process.cwd(), filePath);
  const dir = path.dirname(resolved);
  if (!fs.existsSync(dir)) {
    throw new Error(
      `Veritabanı dizini bulunamadı: ${dir}\n` +
        `DATABASE_URL="${databaseUrl}" bu makinede geçerli bir yol değil.\n\n` +
        `Bu genelde "railway run" komutunun, bağlı Railway ortamının DATABASE_URL ` +
        `değerini YEREL makinenize enjekte edip komutu yerel olarak çalıştırmasından ` +
        `kaynaklanır — komut Railway konteynerinin İÇİNDE çalışmaz. Eğer DATABASE_URL ` +
        `bir Railway volume'una (örn. /app/data/dev.db) işaret ediyorsa, bu script'i ` +
        `"railway run" yerine konteynerin içinde bir kabuk açarak ("railway ssh" veya ` +
        `Railway panelindeki "Shell" sekmesi) çalıştırın.`
    );
  }
}

const databaseUrl = process.env.DATABASE_URL ?? "file:./prisma/dev.db";
assertDatabasePathIsReachable(databaseUrl);

const adapter = new PrismaBetterSqlite3({ url: databaseUrl });
const prisma = new PrismaClient({ adapter });

const COMPANY_NAME = "Yiğit İnşaat";
const TARGET_SALES = Number(process.env.YIGIT_SALES_COUNT ?? 200);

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

// ---------- fixed extra projects/agents (idempotent: looked up by name first) ----------
const EXTRA_PROJECT_DEFS = [
  { name: "YİĞİT Residence", description: "Şehir merkezinde, yüksek katlı modern rezidans projesi.", unitCount: 45 },
  { name: "YİĞİT Marina", description: "Marina kıyısında, deniz manzaralı prestij konut projesi.", unitCount: 45 },
];

const EXTRA_AGENT_DEFS = [
  { name: "Yeliz Korkmaz", firmName: "Korkmaz Gayrimenkul", phone: "0536 551 22 33", email: "yeliz@korkmazgayrimenkul.com", rate: 0.09 },
  { name: "Tolga Şen", firmName: "Şen Emlak Danışmanlık", phone: "0537 662 33 44", email: "tolga@senemlak.com", rate: 0.14 },
  { name: "Ayça Bilgin", firmName: "Bilgin Gayrimenkul", phone: "0538 773 44 55", email: "ayca@bilgingayrimenkul.com", rate: 0.2 },
];

async function ensureExtraProjects(companyId: string) {
  for (const def of EXTRA_PROJECT_DEFS) {
    const existing = await prisma.project.findFirst({ where: { companyId, name: def.name } });
    if (existing) {
      console.log(`  proje zaten mevcut, atlanıyor: ${def.name}`);
      continue;
    }
    const project = await prisma.project.create({
      data: { companyId, name: def.name, description: def.description },
    });
    const rows = [];
    let seq = 1;
    while (rows.length < def.unitCount) {
      const unitNo = `D${seq}`;
      seq += 1;
      const type = pick(TYPES);
      const [minArea, maxArea] = TYPE_AREA[type];
      rows.push({
        projectId: project.id,
        unitNo,
        floor: randInt(1, 14),
        type,
        orientation: pick(ORIENTATIONS),
        areaM2: round2(randFloat(minArea, maxArea)),
        status: "MUSAIT" as const,
      });
    }
    await prisma.apartment.createMany({ data: rows });
    console.log(`  + yeni proje: ${def.name} (${rows.length} daire)`);
  }
}

// Returns a map of agentId -> fixed commission rate for the EXTRA_AGENT_DEFS
// agents (whether just-created or already existing from a prior run), so
// sales assigned to one of them use its intended rate instead of the random
// range used for pre-existing agents that have no stored rate.
async function ensureExtraAgents(companyId: string): Promise<Record<string, number>> {
  const rateOverrides: Record<string, number> = {};
  for (const def of EXTRA_AGENT_DEFS) {
    let agent = await prisma.agent.findFirst({ where: { companyId, name: def.name } });
    if (agent) {
      console.log(`  emlakçı zaten mevcut, atlanıyor: ${def.name}`);
    } else {
      agent = await prisma.agent.create({
        data: { companyId, name: def.name, firmName: def.firmName, phone: def.phone, email: def.email },
      });
      console.log(`  + yeni emlakçı: ${def.name} (%${round2(def.rate * 100)} komisyon)`);
    }
    rateOverrides[agent.id] = def.rate;
  }
  return rateOverrides;
}

async function main() {
  const now = new Date();

  const company = await prisma.company.findFirst({ where: { name: COMPANY_NAME } });
  if (!company) {
    throw new Error(
      `"${COMPANY_NAME}" adlı şirket bulunamadı. Önce /setup akışıyla veya admin panelden şirketi oluşturun.`
    );
  }
  console.log(`Şirket bulundu: ${company.name} (${company.id})`);

  const existingSaleCount = await prisma.sale.count({ where: { companyId: company.id } });
  console.log(`Mevcut satış sayısı: ${existingSaleCount} (bu script üzerine ${TARGET_SALES} yeni satış ekleyecek)`);

  console.log("Ek proje kontrolü:");
  await ensureExtraProjects(company.id);
  console.log("Ek emlakçı kontrolü:");
  const agentRateOverrides = await ensureExtraAgents(company.id);

  const projects = await prisma.project.findMany({
    where: { companyId: company.id },
    include: { apartments: true },
  });
  if (projects.length === 0) {
    throw new Error(
      `"${COMPANY_NAME}" için hiç proje bulunamadı ve ek projeler oluşturulamadı — beklenmeyen bir durum.`
    );
  }

  const users = await prisma.user.findMany({ where: { companyId: company.id } });
  if (users.length === 0) {
    throw new Error(`"${COMPANY_NAME}" için hiç kullanıcı bulunamadı — satışı oluşturacak bir kullanıcı gerekli.`);
  }
  const finansUsers = users.filter((u) => u.role === "FINANS");
  const createdByPool = finansUsers.length > 0 ? finansUsers : users;
  const salesReps = users.filter((u) => u.role === "SATIS");

  const agents = await prisma.agent.findMany({ where: { companyId: company.id } });
  console.log(`  ${agents.length} emlakçı toplam, satışlara rastgele dağıtılacak.`);

  // ---------- top up apartment inventory in EXISTING projects only, if short ----------
  let available: { id: string; projectId: string; type: string; unitNo: string }[] = projects.flatMap((p) =>
    p.apartments
      .filter((a) => a.status === "MUSAIT")
      .map((a) => ({ id: a.id, projectId: a.projectId, type: a.type, unitNo: a.unitNo }))
  );
  if (available.length < TARGET_SALES) {
    const deficit = TARGET_SALES - available.length;
    const perProject = Math.ceil(deficit / projects.length);
    let stillNeeded = deficit;
    for (const project of projects) {
      if (stillNeeded <= 0) break;
      const existingUnitNos = new Set(project.apartments.map((a) => a.unitNo));
      const toAdd = Math.min(perProject, stillNeeded);
      const newRows = [];
      let seq = 1;
      while (newRows.length < toAdd) {
        const unitNo = `EK${seq}`;
        seq += 1;
        if (existingUnitNos.has(unitNo)) continue;
        const type = pick(TYPES);
        const [minArea, maxArea] = TYPE_AREA[type];
        newRows.push({
          projectId: project.id,
          unitNo,
          floor: randInt(1, 14),
          type,
          orientation: pick(ORIENTATIONS),
          areaM2: round2(randFloat(minArea, maxArea)),
          status: "MUSAIT" as const,
        });
      }
      if (newRows.length > 0) {
        await prisma.apartment.createMany({ data: newRows });
        console.log(`  + ${newRows.length} yeni daire eklendi (${project.name})`);
        stillNeeded -= newRows.length;
      }
    }
    available = (
      await prisma.apartment.findMany({
        where: { project: { companyId: company.id }, status: "MUSAIT" },
      })
    ).map((a) => ({ id: a.id, projectId: a.projectId, type: a.type, unitNo: a.unitNo }));
  }

  const salePool = shuffle(available).slice(0, TARGET_SALES);
  if (salePool.length < TARGET_SALES) {
    console.log(
      `  (uyarı) Yalnızca ${salePool.length} müsait daire oluşturulabildi, ${TARGET_SALES} yerine bu kadar satış eklenecek.`
    );
  }

  // ---------- sales ----------
  const customerCache: { id: string }[] = [];
  let salesCreated = 0;
  let cancelledBudget = Math.round(salePool.length * 0.04);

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

    const hasAgent = agents.length > 0 && Math.random() < 0.7;
    const agent = hasAgent ? pick(agents) : null;

    const companyDiscountEur = Math.random() < 0.6 ? round2(listPriceEur * randFloat(0, 0.04)) : 0;
    const agentCommissionDiscountEur = agent && Math.random() < 0.3 ? round2(listPriceEur * randFloat(0, 0.02)) : 0;

    const salePriceEur = round2(listPriceEur - companyDiscountEur - agentCommissionDiscountEur);
    const commissionRate = agent ? agentRateOverrides[agent.id] ?? round2(randFloat(0.08, 0.18)) : 0;
    const commissionAmountEur = agent ? round2(salePriceEur * commissionRate) : 0;
    const basePriceEur = round2(salePriceEur - commissionAmountEur);
    const extraWorksAmountEur = Math.random() < 0.2 ? round2(randFloat(5000, 35000)) : 0;

    const contractDate = randomDateBetween(new Date("2023-01-01"), new Date("2026-12-31"));
    const salesRep = salesReps.length > 0 && Math.random() < 0.85 ? pick(salesReps) : null;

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
        createdById: pick(createdByPool).id,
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

  console.log(`+ ${salesCreated} satış eklendi (${customerCache.length} benzersiz müşteri)`);
  console.log(`Toplam satış sayısı: ${existingSaleCount + salesCreated}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
