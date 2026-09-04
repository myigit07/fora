import type { Prisma } from "@/generated/prisma/client";

// A Sale-where fragment matching every sale a customer is a buyer on. v2: the
// authoritative buyer list is the Sale's Contract → ContractCustomer (applied
// uniformly to every apartment in the contract), so a customer "owns" a sale when
// they appear in that contract's buyer list. The legacy `customerId` branch still
// catches pre-contract sales (contractId null) that have no ContractCustomer rows.
// Use this instead of a bare `{ customerId }` filter wherever "this customer's
// sales / contracts" is the intent, so co-buyers are never silently missed.
export function customerIsBuyer(customerId: string): Prisma.SaleWhereInput {
  return {
    OR: [
      { customerId },
      { contract: { customers: { some: { customerId } } } },
    ],
  };
}
