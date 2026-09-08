export type InstallmentStatus =
  | "ODENDI"
  | "KISMI_ODENDI"
  | "KISMI_ODENDI_GECIKMIS"
  | "GECIKMIS"
  | "BEKLIYOR";

export const INSTALLMENT_STATUS_LABELS: Record<InstallmentStatus, string> = {
  ODENDI: "Ödendi",
  KISMI_ODENDI: "Kısmi Ödendi",
  KISMI_ODENDI_GECIKMIS: "Kısmi Ödendi (Gecikmiş)",
  GECIKMIS: "Gecikmiş",
  BEKLIYOR: "Bekliyor",
};

// Float tolerance — the same epsilon the waterfall has always used, now applied
// consistently to the per-installment remaining balance so a few cents of
// rounding never surface as a phantom "€0,004 kalan" or a not-quite-paid line.
export const INSTALLMENT_EPSILON = 0.01;

// An installment is "overdue" (contributes to vadesi-geçen tutar) when it is past
// its due date AND still owes money — whether it was untouched (GECIKMIS) or only
// partially covered by the waterfall (KISMI_ODENDI_GECIKMIS).
export function isOverdueStatus(s: InstallmentStatus): boolean {
  return s === "GECIKMIS" || s === "KISMI_ODENDI_GECIKMIS";
}

export type InstallmentInput = {
  id: string;
  dueDate: Date;
  amountEur: number;
  // Optional — used only to break ties when two installments share a dueDate, so
  // the allocation order is deterministic. Aggregate totals are unaffected by it.
  installmentNo?: number;
};

export type InstallmentAllocation = {
  status: InstallmentStatus;
  // How much of totalCollected the waterfall allocated to THIS installment
  // (0 .. amountEur).
  paidAmount: number;
  // amountEur - paidAmount, epsilon-clamped to 0 (never negative).
  remaining: number;
};

export type InstallmentAllocationResult = {
  byId: Record<string, InstallmentAllocation>;
  // Collected beyond the sum of ALL installment amounts (max(0, collected - Σ)).
  // When there is no installment plan at all, the entire collected amount is
  // overpayment (nothing to allocate against).
  totalOverpayment: number;
};

/**
 * FIFO waterfall allocation of a Sale's (or ORTAK Contract's) total collected
 * amount across its installments, oldest-first — ordered by (dueDate, then
 * installmentNo) for deterministic tie-breaking. Collections are NOT linked to a
 * specific installment in the schema, so this is the SINGLE source of truth for
 * per-installment paid/remaining/status and the Sale/Contract-level overpayment.
 *
 * Compute-on-read: it holds no stored state, so it always reflects the current
 * collection set — adding, editing or deleting a collection is picked up on the
 * next read with no stale allocation anywhere.
 */
export function computeInstallmentAllocations(
  installments: InstallmentInput[],
  totalCollected: number
): InstallmentAllocationResult {
  const sorted = [...installments].sort((a, b) => {
    const d = a.dueDate.getTime() - b.dueDate.getTime();
    if (d !== 0) return d;
    return (a.installmentNo ?? 0) - (b.installmentNo ?? 0);
  });

  let pool = Math.max(0, totalCollected);
  const now = new Date();
  const byId: Record<string, InstallmentAllocation> = {};
  let totalAmount = 0;

  for (const inst of sorted) {
    const amount = inst.amountEur;
    totalAmount += amount;

    const paid = Math.min(amount, pool);
    pool -= paid;
    let remaining = amount - paid;
    if (remaining < INSTALLMENT_EPSILON) remaining = 0;

    const fullyPaid = remaining === 0;
    const partiallyPaid = !fullyPaid && paid > INSTALLMENT_EPSILON;
    const overdue = inst.dueDate < now;

    let status: InstallmentStatus;
    if (fullyPaid) {
      status = "ODENDI";
    } else if (partiallyPaid) {
      status = overdue ? "KISMI_ODENDI_GECIKMIS" : "KISMI_ODENDI";
    } else {
      status = overdue ? "GECIKMIS" : "BEKLIYOR";
    }

    byId[inst.id] = {
      status,
      paidAmount: fullyPaid ? amount : paid,
      remaining,
    };
  }

  const overpay = totalCollected - totalAmount;
  const totalOverpayment = overpay > INSTALLMENT_EPSILON ? overpay : 0;

  return { byId, totalOverpayment };
}

/**
 * Status-only view over {@link computeInstallmentAllocations} — for read sites
 * that render just the status badge and don't need paid/remaining. Same math,
 * single source of truth.
 */
export function computeInstallmentStatuses(
  installments: InstallmentInput[],
  totalCollected: number
): Record<string, InstallmentStatus> {
  const { byId } = computeInstallmentAllocations(installments, totalCollected);
  const out: Record<string, InstallmentStatus> = {};
  for (const id in byId) out[id] = byId[id].status;
  return out;
}
