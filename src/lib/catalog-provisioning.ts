import type { PrismaClient } from "@/generated/prisma/client";

// Single source of truth for the default per-company config catalogs. Before
// Step 1b these four lists lived (hardcoded) in prisma/seed.ts as GLOBAL
// catalogs; catalogs are now company-scoped, so provisioning happens per
// company via provisionCompanyCatalogs() below, reused by:
//   - prisma/seed.ts (per-company seeding)
//   - src/app/admin/companies/new (admin "Firma Oluştur" — the only company-
//     creation path; the old public /setup bootstrap flow was removed)
//   - scripts/provision-company-catalogs.ts (idempotent backfill for existing
//     companies / safety net)
// The order of each array is the initial sortOrder.

export const DEFAULT_EXPENSE_ITEMS = [
  "İskan harcı",
  "Tapu %4 harcı",
  "Döner sermaye ücreti",
  "Ekspertiz masrafı",
  "DAB masrafı",
  "Abonelikler",
  "Avukat hizmet ücreti",
] as const;

export const DEFAULT_APARTMENT_TYPES = [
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
] as const;

export const DEFAULT_FACADE_OPTIONS = [
  "Kuzey",
  "Güney",
  "Doğu",
  "Batı",
  "Kuzey-Doğu",
  "Kuzey-Batı",
  "Güney-Doğu",
  "Güney-Batı",
] as const;

export const DEFAULT_CURRENCY_OPTIONS = ["TRY", "USD", "EUR", "GBP", "RUB"] as const;

// Sale-specific "Daire özellikleri" starter set — this is exactly the previously
// hardcoded APARTMENT_FEATURES list (see satislar/apartment-features.ts), moved
// here so every company gets it provisioned and can then customise it per-company.
export const DEFAULT_APARTMENT_FEATURES = [
  "Buzdolabı",
  "Çamaşır makinesi",
  "Bulaşık makinesi",
  "Davlumbaz",
  "Ocak",
  "Fırın",
  "Mikrodalga",
  "Ani su ısıtıcı",
  "Odalarda klima",
  "Banyolar yerden ısıtma",
  "Tüm daireler yerden ısıtma",
] as const;

// "Site özellikleri" starter set — exactly the previously hardcoded SITE_FEATURES
// list (see tanimlar/projeler/site-features.ts), moved here as {name, nameRu,
// nameEn} triples so every company gets it provisioned WITH Russian + English
// translations (contracts render {ozellik_adi_ru} / {ozellik_adi_en} from day one
// instead of blank). Order = initial sortOrder. Only NEW rows get these (see
// provisionOne) — existing companies fill translations by hand in /admin.
export const DEFAULT_SITE_FEATURES = [
  { name: "Kapalı otopark", nameRu: "Крытая парковка", nameEn: "Indoor parking" },
  { name: "Açık otopark", nameRu: "Открытая парковка", nameEn: "Outdoor parking" },
  { name: "Kapalı yüzme havuzu", nameRu: "Крытый бассейн", nameEn: "Indoor swimming pool" },
  { name: "Açık yüzme havuzu", nameRu: "Открытый бассейн", nameEn: "Outdoor swimming pool" },
  { name: "Fitness/spor salonu", nameRu: "Фитнес/спортзал", nameEn: "Fitness/gym" },
  { name: "7/24 güvenlik", nameRu: "Охрана 24/7", nameEn: "24/7 security" },
  { name: "Kamera sistemi", nameRu: "Система видеонаблюдения", nameEn: "CCTV system" },
  { name: "Çocuk oyun alanı", nameRu: "Детская площадка", nameEn: "Children's playground" },
  { name: "Sosyal tesis/clubhouse", nameRu: "Клубный дом", nameEn: "Social facility/clubhouse" },
  { name: "Jeneratör", nameRu: "Генератор", nameEn: "Generator" },
  { name: "Kreş", nameRu: "Детский сад", nameEn: "Kindergarten" },
  { name: "Sauna", nameRu: "Сауна", nameEn: "Sauna" },
  { name: "Türk hamamı", nameRu: "Турецкая баня (хамам)", nameEn: "Turkish bath (hammam)" },
  { name: "Tenis kortu", nameRu: "Теннисный корт", nameEn: "Tennis court" },
  { name: "Basketbol sahası", nameRu: "Баскетбольная площадка", nameEn: "Basketball court" },
  { name: "Yürüyüş parkuru", nameRu: "Беговая дорожка", nameEn: "Walking/jogging track" },
  { name: "Engelli erişimi", nameRu: "Доступ для инвалидов", nameEn: "Disabled access" },
  {
    name: "Elektrikli araç şarj istasyonu",
    nameRu: "Зарядная станция для электромобилей",
    nameEn: "Electric vehicle charging station",
  },
  { name: "Concierge/resepsiyon", nameRu: "Консьерж/ресепшн", nameEn: "Concierge/reception" },
  { name: "Peyzaj/yeşil alan", nameRu: "Ландшафт/зелёная зона", nameEn: "Landscaping/green area" },
] as const;

// "Dükkan özellikleri" starter set — replaces the previously hardcoded static
// "8.2 DÜKKAN ÖZELLİKLERİ" text in the sample Word template, now data-backed like
// site features. {name, nameRu, nameEn} triples so contracts render
// {ozellik_adi_ru} / {ozellik_adi_en} from day one. Order = initial sortOrder;
// every company can customise it afterwards.
export const DEFAULT_STORE_FEATURES = [
  { name: "Çelik giriş kapısı", nameRu: "Стальная входная дверь", nameEn: "Steel entrance door" },
  {
    name: "Antrede gömme vestiyer",
    nameRu: "Встроенный гардероб в прихожей",
    nameEn: "Built-in wardrobe in the entrance hall",
  },
  {
    name: "Lake veya ahşap kaplama mutfak dolapları",
    nameRu: "Кухонные шкафы с лаковым или деревянным покрытием",
    nameEn: "Lacquered or wood-finish kitchen cabinets",
  },
  {
    name: "Granit veya mermer mutfak tezgahı",
    nameRu: "Гранитная или мраморная кухонная столешница",
    nameEn: "Granite or marble kitchen countertop",
  },
  {
    name: "Islak zeminler seramik kaplama",
    nameRu: "Керамическое покрытие полов в мокрых зонах",
    nameEn: "Ceramic flooring in wet areas",
  },
  { name: "Duşakabin", nameRu: "Душевая кабина", nameEn: "Shower cabin" },
  {
    name: "Vitrifiye ve batarya takımları",
    nameRu: "Комплект сантехники и смесителей",
    nameEn: "Sanitary ware and faucet sets",
  },
  {
    name: "PVC ısı yalıtımlı çift cam doğrama",
    nameRu: "ПВХ-окна с двойным энергосберегающим стеклопакетом",
    nameEn: "PVC double-glazed heat-insulated windows",
  },
  { name: "Görüntülü diafon", nameRu: "Видеодомофон", nameEn: "Video intercom" },
  {
    name: "Klima altyapısı",
    nameRu: "Инфраструктура для кондиционера",
    nameEn: "Air conditioning infrastructure",
  },
  { name: "Yerden ısıtma", nameRu: "Тёплый пол", nameEn: "Underfloor heating" },
  { name: "Vitrin camı", nameRu: "Витринное стекло", nameEn: "Display/shop window glass" },
  { name: "Otomatik kepenk", nameRu: "Автоматические рольставни", nameEn: "Automatic shutter" },
  { name: "Bağımsız tuvalet", nameRu: "Отдельный туалет", nameEn: "Separate/private toilet" },
] as const;

// A default item is either a bare name (name-only catalogs) or a {name, nameRu,
// nameEn} entry (catalogs whose model has the optional translated-name columns,
// e.g. site features).
type CatalogDefault = string | { name: string; nameRu?: string; nameEn?: string };

// Any client that exposes the seven catalog delegates — the full PrismaClient or
// an interactive-transaction client both satisfy this.
type CatalogClient = Pick<
  PrismaClient,
  | "expenseItemType"
  | "apartmentTypeOption"
  | "facadeOption"
  | "currencyOption"
  | "apartmentFeatureOption"
  | "siteFeatureOption"
  | "storeFeatureOption"
>;

async function provisionOne(
  delegate: {
    upsert(args: {
      where: { companyId_name: { companyId: string; name: string } };
      create: {
        companyId: string;
        name: string;
        sortOrder: number;
        nameRu?: string;
        nameEn?: string;
      };
      update: Record<string, never>;
    }): Promise<unknown>;
  },
  companyId: string,
  items: readonly CatalogDefault[]
): Promise<void> {
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const name = typeof item === "string" ? item : item.name;
    const nameRu = typeof item === "string" ? undefined : item.nameRu;
    const nameEn = typeof item === "string" ? undefined : item.nameEn;
    await delegate.upsert({
      where: { companyId_name: { companyId, name } },
      // Only set sortOrder/nameRu/nameEn on first insert; never clobber an admin's
      // reordering, deactivation or translation edits on re-run (idempotent) —
      // existing companies' rows are NOT backfilled with nameEn (filled in /admin).
      create: {
        companyId,
        name,
        sortOrder: i,
        ...(nameRu ? { nameRu } : {}),
        ...(nameEn ? { nameEn } : {}),
      },
      update: {},
    });
  }
}

/**
 * Idempotently provision the seven default catalogs for a company. Safe to
 * re-run: existing rows (matched by the [companyId, name] unique) are left
 * untouched, so no duplicates and no clobbering of admin edits.
 */
export async function provisionCompanyCatalogs(
  client: CatalogClient,
  companyId: string
): Promise<void> {
  await provisionOne(client.expenseItemType, companyId, DEFAULT_EXPENSE_ITEMS);
  await provisionOne(client.apartmentTypeOption, companyId, DEFAULT_APARTMENT_TYPES);
  await provisionOne(client.facadeOption, companyId, DEFAULT_FACADE_OPTIONS);
  await provisionOne(client.currencyOption, companyId, DEFAULT_CURRENCY_OPTIONS);
  await provisionOne(
    client.apartmentFeatureOption,
    companyId,
    DEFAULT_APARTMENT_FEATURES
  );
  await provisionOne(client.siteFeatureOption, companyId, DEFAULT_SITE_FEATURES);
  await provisionOne(client.storeFeatureOption, companyId, DEFAULT_STORE_FEATURES);
}
