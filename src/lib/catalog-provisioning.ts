import type { PrismaClient } from "@/generated/prisma/client";

// Single source of truth for the default per-company config catalogs. Before
// Step 1b these four lists lived (hardcoded) in prisma/seed.ts as GLOBAL
// catalogs; catalogs are now company-scoped, so provisioning happens per
// company via provisionCompanyCatalogs() below, reused by:
//   - prisma/seed.ts (per-company seeding)
//   - src/app/setup/actions.ts (initial company bootstrap)
//   - src/app/admin/companies/new (admin "Firma Oluştur")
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

// Any client that exposes the five catalog delegates — the full PrismaClient or
// an interactive-transaction client both satisfy this.
type CatalogClient = Pick<
  PrismaClient,
  | "expenseItemType"
  | "apartmentTypeOption"
  | "facadeOption"
  | "currencyOption"
  | "apartmentFeatureOption"
>;

async function provisionOne(
  delegate: {
    upsert(args: {
      where: { companyId_name: { companyId: string; name: string } };
      create: { companyId: string; name: string; sortOrder: number };
      update: Record<string, never>;
    }): Promise<unknown>;
  },
  companyId: string,
  names: readonly string[]
): Promise<void> {
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    await delegate.upsert({
      where: { companyId_name: { companyId, name } },
      // Only set sortOrder on first insert; never clobber an admin's reordering
      // or deactivation on re-run (idempotent).
      create: { companyId, name, sortOrder: i },
      update: {},
    });
  }
}

/**
 * Idempotently provision the five default catalogs for a company. Safe to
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
}
