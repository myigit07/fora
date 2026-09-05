// Lightweight buyer-name helpers shared across read-sites (reports, WhatsApp,
// search, audit, cards). Kept dependency-free (no docx/pizzip) so importing it into
// server code doesn't drag the contract-fill engine's heavy deps along. fill.ts
// re-exports formatBuyerNameList from here for the contract documents.

// Join buyer names Turkish-style: 1 → "Ad Soyad"; 2 → "Ad Soyad ve Ad Soyad";
// 3+ → "A, B ve C".
export function formatBuyerNameList(names: string[]): string {
  const clean = names.map((n) => n.trim()).filter((n) => n.length > 0);
  if (clean.length === 0) return "";
  if (clean.length === 1) return clean[0];
  return `${clean.slice(0, -1).join(", ")} ve ${clean[clean.length - 1]}`;
}

// Minimal shape a sale must satisfy to resolve its buyers: the contract's uniform
// buyer list (Contract.customers). v2/Faz 3: the deprecated Sale.customer bridge is
// gone — every sale is contract-wrapped, so the buyer list is the sole source.
export type SaleBuyersShape = {
  contract: { customers: { customer: { name: string } }[] } | null;
};

// Ordered buyer names for a sale, sourced from its contract's uniform buyer list.
export function saleBuyerNames(sale: SaleBuyersShape): string[] {
  return sale.contract?.customers.map((c) => c.customer.name) ?? [];
}

// The joined buyer display name for a sale (Turkish-style), for anywhere a single
// combined string is shown (report rows, audit labels, list columns, …).
export function saleBuyerDisplayName(sale: SaleBuyersShape): string {
  return formatBuyerNameList(saleBuyerNames(sale));
}

// Prisma include fragment that satisfies SaleBuyersShape — spread into a Sale
// select/include so a sale carries what saleBuyerNames/saleBuyerDisplayName need.
export const SALE_BUYERS_SELECT = {
  contract: {
    select: {
      customers: {
        orderBy: { sortOrder: "asc" as const },
        select: { customer: { select: { name: true } } },
      },
    },
  },
} as const;
