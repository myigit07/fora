export type InstallmentStatus = "ODENDI" | "BEKLIYOR" | "GECIKMIS";

export const INSTALLMENT_STATUS_LABELS: Record<InstallmentStatus, string> = {
  ODENDI: "Ödendi",
  BEKLIYOR: "Bekliyor",
  GECIKMIS: "Gecikmiş",
};

/**
 * Collections aren't linked to specific installments in the schema, so paid-off
 * status is derived by allocating the total collected amount against installments
 * oldest-due-date-first (a waterfall), matching how "remaining balance" is computed.
 */
export function computeInstallmentStatuses(
  installments: { id: string; dueDate: Date; amountEur: number }[],
  totalCollected: number
): Record<string, InstallmentStatus> {
  const sorted = [...installments].sort(
    (a, b) => a.dueDate.getTime() - b.dueDate.getTime()
  );
  let remaining = totalCollected;
  const now = new Date();
  const result: Record<string, InstallmentStatus> = {};

  for (const inst of sorted) {
    if (remaining >= inst.amountEur - 0.01) {
      result[inst.id] = "ODENDI";
      remaining -= inst.amountEur;
    } else {
      result[inst.id] = inst.dueDate < now ? "GECIKMIS" : "BEKLIYOR";
      remaining = 0;
    }
  }

  return result;
}
