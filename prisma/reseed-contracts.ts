// ─────────────────────────────────────────────────────────────────────────────
// F3 RESEED OUTLINE — Sözleşme (Contract) demo data.  *** DO NOT RUN YET ***
// ─────────────────────────────────────────────────────────────────────────────
//
// This is a deliberately INERT skeleton written during F0 so the F3 phase has a
// concrete plan to fill in. It refuses to run (see the guard at the bottom) until
// someone removes the guard on purpose — F0 must never mutate data.
//
// GOAL (F3, v2): wipe the test/demo sales ledger and regenerate it under the new
// Contract layer, exercising every shape the read/entry code must handle:
//   • a single-daire contract  (1 Sale, 1 buyer)                  — today's norm
//   • a multi-daire, single-buyer contract (2–3 Sales, 1 buyer)   — TOPLU today
//   • a multi-daire, multi-buyer contract  (2–3 Sales, 2 buyers)  — NEW
//     (v2: the buyer list is UNIFORM across the contract — every buyer co-owns
//      every apartment; there are NO per-apartment buyer subsets)
//   • at least one contract per payment mode:
//       - DAIRE_BAZLI: per-Sale Installment/Collection rows (Installment.saleId set)
//       - ORTAK:       ONE shared plan attached to the Contract itself
//                      (Installment.contractId set, saleId null); ORTAK is only
//                      valid when every daire is in the SAME project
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
//   contract_customers, contract_counters, contracts,
//   customers, agents
//   (NOTE v2: sale_customers and contract_payment_entries no longer exist.)
//
// Reuse, do NOT re-implement:
//   • distributeByPriceRatio  from "../src/lib/contract/distribute"
//       — split a negotiated commission total by price ratio (v2: NO LONGER used
//         for installment splitting — ORTAK plans are not split per daire).
//   • reserveContractNumber   from "../src/lib/contract/contract-number"
//       — allocate each Contract's number inside its create transaction so the
//         ContractCounter rows and numbers match how the live flow does it.
//   • planContract            from "../src/lib/contract/plan"
//   • computeSalePricing logic (satislar/actions.ts) for the COMPUTED commission
//     path so seeded pricing matches the live create flow.
//
// INVARIANTS the seeder must uphold (assert before commit):
//   • every Sale has a contractId
//   • a contract's buyer list is UNIFORM: every Sale.customerId equals the
//     contract's first ContractCustomer (sortOrder 0), and every buyer is in CC
//   • ORTAK installments attach to the Contract (saleId null); DAIRE_BAZLI ones
//     attach to the Sale (contractId null) — exactly one of the two per row
//   • sum of CONTRACT_DISTRIBUTED commissions in a contract ===
//     contract.negotiatedCommissionTotalEur exactly
//   • contractNumber is unique per company and gap-free within a year
//
// Run (ONLY in F3, after removing the guard):  npx tsx prisma/reseed-contracts.ts

import "dotenv/config";

function main(): never {
  throw new Error(
    "reseed-contracts.ts is still an INERT outline (comments only) and is " +
      "intentionally not runnable. Its documented behavior WIPES all sales/" +
      "customers/agents — do NOT run it to 'refresh a few test contracts'. For " +
      "non-destructive v2 test contracts that wrap existing sales, use " +
      "scripts/f1-test-contracts.ts instead. Implement + un-guard this only when " +
      "a full ledger reseed is actually intended (F3).",
  );
}

main();
