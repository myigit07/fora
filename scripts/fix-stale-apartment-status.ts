// Stale daire durumu onarımı — "Satıldı" yalnız gerçek aktif satıştan gelmelidir.
//
// Neden: Daireler listesi eskiden ham Apartment.status alanını gösteriyordu; bir
// dizi eski/stale kayıt (seed + F3 reseed'in serbest bırakmadığı SATILDI daireler)
// aktif satışı olmadığı hâlde "Satıldı" görünüyordu. Kod artık gösterilen durumu
// aktif satış varlığından TÜRETİYOR, ama bu script saklanan alanı da hizalar ki
// filtre/dışa-aktarma/diğer okumalar temiz olsun.
//
//   npx tsx scripts/fix-stale-apartment-status.ts          # DRY-RUN (varsayılan): yalnız sayım, yazma yok
//   npx tsx scripts/fix-stale-apartment-status.ts --apply  # gerçek güncelleme
//
// İki tutarsızlık sınıfını düzeltir (tüm şirketler, şirket bazında raporlar):
//   A) status = SATILDI ama AKTIF satışı YOK            → MUSAIT (bildirilen bug)
//   B) AKTIF satışı VAR ama status != SATILDI           → SATILDI (ters tutarsızlık)
// REZERVE + aktif satışı olmayan daireler KASITLIDIR (rezerve işareti) — dokunulmaz.
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL ?? "postgresql://localhost:5432/mfp",
});
const prisma = new PrismaClient({ adapter });

const APPLY = process.argv.includes("--apply");

type Row = {
  id: string;
  unitNo: string;
  status: string;
  companyName: string;
  activeSaleCount: number;
};

async function main() {
  console.log(
    `\n=== Stale daire durumu onarımı — ${APPLY ? "APPLY (yazacak)" : "DRY-RUN (yalnız sayım)"} ===\n`
  );

  // Her daireyi projesi→şirketi ve aktif (AKTIF) satış sayısıyla çek.
  const apartments = await prisma.apartment.findMany({
    select: {
      id: true,
      unitNo: true,
      status: true,
      project: { select: { company: { select: { id: true, name: true } } } },
      _count: { select: { sales: { where: { status: "AKTIF" } } } },
    },
    orderBy: [{ unitNo: "asc" }],
  });

  const toMusait: Row[] = []; // A: SATILDI ama aktif satış yok
  const toSatildi: Row[] = []; // B: aktif satış var ama SATILDI değil

  for (const a of apartments) {
    const activeSaleCount = a._count.sales;
    const row: Row = {
      id: a.id,
      unitNo: a.unitNo,
      status: a.status,
      companyName: a.project.company.name,
      activeSaleCount,
    };
    if (a.status === "SATILDI" && activeSaleCount === 0) {
      toMusait.push(row);
    } else if (activeSaleCount > 0 && a.status !== "SATILDI") {
      toSatildi.push(row);
    }
  }

  // Şirket bazında özet.
  const byCompany = new Map<
    string,
    { toMusait: number; toSatildi: number }
  >();
  for (const r of toMusait) {
    const e = byCompany.get(r.companyName) ?? { toMusait: 0, toSatildi: 0 };
    e.toMusait += 1;
    byCompany.set(r.companyName, e);
  }
  for (const r of toSatildi) {
    const e = byCompany.get(r.companyName) ?? { toMusait: 0, toSatildi: 0 };
    e.toSatildi += 1;
    byCompany.set(r.companyName, e);
  }

  console.log(`Toplam daire: ${apartments.length}`);
  console.log(
    `A) SATILDI → MUSAIT (aktif satışı yok)  : ${toMusait.length}`
  );
  console.log(
    `B) → SATILDI (aktif satışı var, durum yanlış): ${toSatildi.length}\n`
  );

  if (byCompany.size > 0) {
    console.log("Şirket bazında:");
    for (const [name, e] of byCompany) {
      console.log(`  • ${name}: A=${e.toMusait}  B=${e.toSatildi}`);
    }
    console.log("");
  }

  // Örnek satırlar (en fazla 20).
  const sample = (rows: Row[], label: string) => {
    if (rows.length === 0) return;
    console.log(`${label} örnekleri (ilk ${Math.min(20, rows.length)}):`);
    for (const r of rows.slice(0, 20)) {
      console.log(
        `  - ${r.companyName} · Daire ${r.unitNo} (mevcut: ${r.status}, aktif satış: ${r.activeSaleCount})`
      );
    }
    console.log("");
  };
  sample(toMusait, "A (SATILDI→MUSAIT)");
  sample(toSatildi, "B (→SATILDI)");

  if (!APPLY) {
    console.log(
      "DRY-RUN — hiçbir şey yazılmadı. Gerçek güncelleme için: --apply\n"
    );
    return;
  }

  if (toMusait.length === 0 && toSatildi.length === 0) {
    console.log("Düzeltilecek kayıt yok. Çıkılıyor.\n");
    return;
  }

  const musaitIds = toMusait.map((r) => r.id);
  const satildiIds = toSatildi.map((r) => r.id);

  const [m, s] = await prisma.$transaction([
    prisma.apartment.updateMany({
      where: { id: { in: musaitIds } },
      data: { status: "MUSAIT" },
    }),
    prisma.apartment.updateMany({
      where: { id: { in: satildiIds } },
      data: { status: "SATILDI" },
    }),
  ]);

  console.log(`APPLY tamam — MUSAIT'e çekilen: ${m.count}, SATILDI'ya çekilen: ${s.count}\n`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
