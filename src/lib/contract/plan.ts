// Pure, DB-free financial planner for the Sözleşme (Contract) creation/editing
// flow (v2). Given the normalized contract input, it produces the exact set of
// per-Sale figures + per-Sale installment rows (DAIRE_BAZLI) OR the single shared
// contract-level schedule (ORTAK) — with NO database access and NO side effects,
// so it is fully deterministic and unit-testable. The action layer
// (contract-actions.ts) turns this plan into Prisma writes inside one transaction.
//
// v2 changes vs F2:
//  • Buyers are contract-level (ContractCustomer), NOT per-daire — they are no
//    longer part of the plan input/output at all.
//  • ORTAK mode (renamed from TEK_GIRIS) no longer SPLITS a shared schedule across
//    daires; the shared installments attach to the Contract as-is. There is no
//    more per-installment price-ratio split and no ContractPaymentEntry.
//  • distributeByPriceRatio is still used — but ONLY to distribute a negotiated
//    TOTAL commission across daires (cent-exact). Never for installments.

import { distributeByPriceRatio } from "./distribute";

export const COMMISSION_RATE = 0.15;

export type CommissionSource = "COMPUTED" | "CONTRACT_DISTRIBUTED";
export type PaymentEntryMode = "DAIRE_BAZLI" | "ORTAK";

export interface PlanInstallmentInput {
  dueDate: Date;
  amountEur: number;
}

export interface PlanDaireInput {
  /** Stable key echoed back on the matching output daire (e.g. array index as string). */
  key: string;
  listPriceEur: number;
  companyDiscountEur: number;
  agentCommissionDiscountEur: number;
  /** DAIRE_BAZLI mode: this daire's own installment schedule. Ignored for ORTAK. */
  installments: PlanInstallmentInput[];
}

export interface PlanContractInput {
  /** Contract sales channel — commission only applies for ACENTE_ILE. */
  salesChannel: "FIRMA_DIREKT" | "FIRMA_TEMSILCISI_DIREKT" | "ACENTE_ILE";
  paymentEntryMode: PaymentEntryMode;
  /** ORTAK mode: the single shared installment schedule (attached to the Contract). */
  sharedInstallments: PlanInstallmentInput[];
  /**
   * Optional negotiated TOTAL commission for a multi-daire ACENTE_ILE contract.
   * When set (> 0), it is distributed by sale-price ratio into each daire's
   * commission and those sales are marked CONTRACT_DISTRIBUTED; the per-daire
   * commission discount is then ignored (this mode has one agreed commission).
   * Null/blank/0 → every daire keeps its own COMPUTED rate × price commission.
   */
  negotiatedCommissionTotalEur: number | null;
  daires: PlanDaireInput[];
}

export interface PlannedInstallment {
  installmentNo: number;
  dueDate: Date;
  amountEur: number;
}

export interface PlannedDaire {
  key: string;
  salePriceEur: number;
  commissionRate: number;
  commissionAmountEur: number;
  basePriceEur: number;
  /** Effective commission discount actually applied (0 in negotiated-total mode). */
  agentCommissionDiscountEur: number;
  commissionSource: CommissionSource;
  /** DAIRE_BAZLI: this daire's own installment rows. ORTAK: [] (plan is contract-level). */
  installments: PlannedInstallment[];
}

export interface ContractPlan {
  daires: PlannedDaire[];
  /** ORTAK contract-level shared schedule (attaches to the Contract); [] for DAIRE_BAZLI. */
  sharedInstallments: PlannedInstallment[];
}

/** Sale price used everywhere as the distribution weight. */
function computeSalePrice(
  d: PlanDaireInput,
  isAgentChannel: boolean,
  negotiated: boolean,
): number {
  // Negotiated-total mode ignores the per-daire commission discount entirely.
  const commissionDiscount = negotiated ? 0 : isAgentChannel ? d.agentCommissionDiscountEur : 0;
  return d.listPriceEur - d.companyDiscountEur - commissionDiscount;
}

/**
 * Build the full contract write-plan from normalized input. Pure + deterministic.
 * Preconditions (enforced upstream by the zod schema / action): at least one
 * daire, prices are numbers.
 */
export function planContract(input: PlanContractInput): ContractPlan {
  const isAgentChannel = input.salesChannel === "ACENTE_ILE";
  const negotiated =
    isAgentChannel &&
    input.daires.length >= 2 &&
    input.negotiatedCommissionTotalEur != null &&
    input.negotiatedCommissionTotalEur > 0;

  // 1) Sale prices (the weight for the commission split).
  const salePrices = input.daires.map((d) => computeSalePrice(d, isAgentChannel, negotiated));

  // 2) Commission per daire.
  const commissions: number[] = (() => {
    if (!isAgentChannel) return input.daires.map(() => 0);
    if (negotiated) {
      const shares = distributeByPriceRatio(
        input.negotiatedCommissionTotalEur as number,
        input.daires.map((_, i) => ({ id: String(i), priceEur: salePrices[i] })),
      );
      return shares.map((s) => s.amountEur);
    }
    // COMPUTED: list * rate - discount, per daire.
    return input.daires.map((d) => d.listPriceEur * COMMISSION_RATE - d.agentCommissionDiscountEur);
  })();

  // 3) ORTAK shared schedule (attaches to the Contract, NOT split across daires).
  const sharedInstallments: PlannedInstallment[] =
    input.paymentEntryMode === "ORTAK"
      ? input.sharedInstallments.map((inst, idx) => ({
          installmentNo: idx + 1,
          dueDate: inst.dueDate,
          amountEur: inst.amountEur,
        }))
      : [];

  // 4) Assemble each daire.
  const daires: PlannedDaire[] = input.daires.map((d, i) => {
    const salePriceEur = salePrices[i];
    const commissionAmountEur = commissions[i];
    const basePriceEur = salePriceEur - commissionAmountEur;
    const commissionRate = salePriceEur > 0 ? commissionAmountEur / salePriceEur : 0;

    const installments: PlannedInstallment[] =
      input.paymentEntryMode === "ORTAK"
        ? [] // ORTAK: the plan lives on the Contract (sharedInstallments).
        : d.installments.map((inst, idx) => ({
            installmentNo: idx + 1,
            dueDate: inst.dueDate,
            amountEur: inst.amountEur,
          }));

    return {
      key: d.key,
      salePriceEur,
      commissionRate,
      commissionAmountEur,
      basePriceEur,
      agentCommissionDiscountEur: negotiated ? 0 : isAgentChannel ? d.agentCommissionDiscountEur : 0,
      commissionSource: negotiated ? "CONTRACT_DISTRIBUTED" : "COMPUTED",
      installments,
    };
  });

  return { daires, sharedInstallments };
}
