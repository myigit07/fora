// ─────────────────────────────────────────────────────────────────────────────
// F3 RESEED OUTLINE — Sözleşme (Contract) demo data.  *** DO NOT RUN YET ***
// ─────────────────────────────────────────────────────────────────────────────
//
// This is a deliberately INERT skeleton written during F0 so the F3 phase has a
// concrete plan to fill in. It refuses to run (see the guard at the bottom) until
// someone removes the guard on purpose — F0 must never mutate data.
//
// GOAL (F3): wipe the test/demo sales ledger and regenerate it under the new
// Contract layer, exercising every shape the read/entry code must handle:
//   • a single-daire contract  (1 Sale, 1 buyer)                  — today's norm
//   • a multi-daire, single-buyer contract (2–3 Sales, 1 buyer)   — TOPLU today
//   • a multi-daire, multi-buyer contract  (2–3 Sales, 2 buyers)  — NEW
//   • at least one contract per payment-entry mode:
//       - DAIRE_BAZLI: per-Sale Installment/Collection rows, contractEntryId null
//       - TEK_GIRIS:   a ContractPaymentEntry whose total was split via
//                      distributeByPriceRatio() into per-Sale rows that all carry
//                      that entry's contractEntryId
//   • one ACENTE_ILE multi-daire contract with a negotiatedCommissionTotalEur,
//     distributed into each Sale's commissionAmountEur with commissionSource =
//     CONTRACT_DISTRIBUTED (the rest stay COMPUTED)
//   • a mix of masraf lines: some daire-tagged (saleId set), some "Ortak"
//     (contractId set, saleId null)
//   • at least one contract where ONE daire is İPTAL and its siblings stay AKTIF
//     (proves cancellation is daire-atomic — decision #5)
//
// KEEP:  companies, users, projects, apartments, all catalogs, contract templates.
// WIPE + REGEN (child-first, respecting FKs):
//   generated_contract_sales, generated_contracts,
//   commission_payments, extra_works_collections, collections, installments,
//   sale_expense_items,
//   sales,
//   contract_customers, contract_payment_entries, contract_counters, contracts,
//   customers, agents
//
// Reuse, do NOT re-implement:
//   • distributeByPriceRatio  from "../src/lib/contract/distribute"
//       — split a TEK_GIRIS total, or a negotiated commission total, by price.
//   • reserveContractNumber   from "../src/lib/contract/contract-number"
//       — allocate each Contract's number inside its create transaction so the
//         ContractCounter rows and numbers match how F2 will do it in prod.
//   • computeSalePricing logic (satislar/actions.ts) for the COMPUTED commission
//     path so seeded pricing matches the live create flow.
//
// INVARIANTS the seeder must uphold (assert before commit):
//   • every Sale has a contractId (F3 tightens the column to non-null afterwards)
//   • sum of each TEK_GIRIS entry's split rows === entry.totalAmountEur exactly
//   • sum of CONTRACT_DISTRIBUTED commissions in a contract ===
//     contract.negotiatedCommissionTotalEur exactly
//   • Sale.customerId (primary buyer) is always ALSO present in ContractCustomer
//   • contractNumber is unique per company and gap-free within a year
//
// Run (ONLY in F3, after removing the guard):  npx tsx prisma/reseed-contracts.ts

import "dotenv/config";

function main(): never {
  throw new Error(
    "reseed-contracts.ts is an F0 outline and is intentionally not runnable yet. " +
      "Implement the steps above and remove this guard in F3.",
  );
}

main();
