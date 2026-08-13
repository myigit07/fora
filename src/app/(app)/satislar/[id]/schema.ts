import { z } from "zod";
import { EXPENSE_PAYERS } from "@/lib/labels";

export const paymentMethodEnum = z.enum(["BANKA", "NAKIT"]);
export const exchangeRateTypeEnum = z.enum(["MERKEZ_BANKASI", "MANUEL"]);

export const collectionSchema = z
  .object({
    collectionDate: z.date({ message: "Tahsilat tarihi gereklidir." }),
    originalCurrency: z.string().min(1, "Para birimi gereklidir."),
    originalAmount: z.number().positive("Tutar pozitif olmalıdır."),
    exchangeRateType: exchangeRateTypeEnum,
    exchangeRate: z.number().positive("Kur pozitif olmalıdır.").optional(),
    paymentMethod: paymentMethodEnum,
    notes: z.string().optional(),
  })
  .refine(
    (data) =>
      data.originalCurrency === "EUR" ||
      data.exchangeRateType !== "MANUEL" ||
      (data.exchangeRate && data.exchangeRate > 0),
    {
      message: "Manuel kur için bir değer girin.",
      path: ["exchangeRate"],
    }
  );

export type CollectionFormValues = z.infer<typeof collectionSchema>;

export const extraWorksCollectionSchema = z.object({
  collectionDate: z.date({ message: "Tahsilat tarihi gereklidir." }),
  originalCurrency: z.string().min(1, "Para birimi gereklidir."),
  originalAmount: z.number().positive("Tutar pozitif olmalıdır."),
  amountEur: z.number().positive("EUR karşılığı pozitif olmalıdır."),
  paymentMethod: paymentMethodEnum,
  notes: z.string().optional(),
});

export type ExtraWorksCollectionFormValues = z.infer<
  typeof extraWorksCollectionSchema
>;

export const commissionPaymentSchema = z.object({
  paymentDate: z.date({ message: "Ödeme tarihi gereklidir." }),
  amountEur: z.number().positive("Tutar pozitif olmalıdır."),
  paymentMethod: paymentMethodEnum,
  notes: z.string().optional(),
});

export type CommissionPaymentFormValues = z.infer<
  typeof commissionPaymentSchema
>;

// Satış Kartı "Masraf kalemi" line-item (repeatable, added/removed individually).
export const saleExpenseItemSchema = z.object({
  expenseItem: z.string().trim().min(1, "Masraf kalemi seçiniz."),
  payer: z.enum(EXPENSE_PAYERS),
  amountEur: z.number().positive("Tutar pozitif olmalıdır."),
});

export type SaleExpenseItemValues = z.infer<typeof saleExpenseItemSchema>;

// Satış Kartı sale-specific "Daire özellikleri" checklist. Values are catalog
// option names (company-scoped ApartmentFeatureOption) stored as plain strings —
// not a fixed enum — so admin-added options and historical values both validate.
export const saleApartmentFeaturesSchema = z.object({
  features: z.array(z.string()),
});

export type SaleApartmentFeaturesValues = z.infer<
  typeof saleApartmentFeaturesSchema
>;
