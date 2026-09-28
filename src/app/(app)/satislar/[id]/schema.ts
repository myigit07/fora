import { z } from "zod";
import { EXPENSE_PAYERS } from "@/lib/labels";

export const paymentMethodEnum = z.enum(["BANKA", "NAKIT"]);
export const exchangeRateTypeEnum = z.enum(["MERKEZ_BANKASI", "MANUEL"]);

// Ortak ödeme formu — tahsilat, komisyon ödemesi ve ek iş tahsilatı (çoklu para
// birimi, CLAUDE.md "Çoklu para birimi kuralları"). Tutarların kendisi
// (contractAmount / amountEur) sunucuda src/lib/payments.ts → src/lib/money
// resolvePaymentAmounts ile üretilir; formdaki elle girişler yalnız gerektiğinde:
//   • manualContractAmount — MANUEL modda (ödeme ≠ sözleşme para birimi) ya da
//     TCMB'ye ulaşılamadığında, SÖZLEŞME para birimindeki karşılık.
//   • manualAmountEur — TCMB'ye ulaşılamadığında (ödeme ≠ EUR) EUR karşılığı.
// Hangisinin gerektiği sözleşme para birimine bağlı olduğundan eksik alan
// kontrolü sunucuda (resolvePaymentAmounts'un açıklayıcı hataları) yapılır.
export const paymentFormSchema = z.object({
  date: z.date({ message: "Tarih gereklidir." }),
  originalCurrency: z.string().min(1, "Para birimi gereklidir."),
  originalAmount: z.number().positive("Tutar pozitif olmalıdır."),
  exchangeRateType: exchangeRateTypeEnum,
  manualContractAmount: z.number().positive("Tutar pozitif olmalıdır.").optional(),
  manualAmountEur: z.number().positive("EUR karşılığı pozitif olmalıdır.").optional(),
  paymentMethod: paymentMethodEnum,
  notes: z.string().optional(),
});

export type PaymentFormValues = z.infer<typeof paymentFormSchema>;

export const collectionSchema = paymentFormSchema;
export type CollectionFormValues = PaymentFormValues;
export const extraWorksCollectionSchema = paymentFormSchema;
export type ExtraWorksCollectionFormValues = PaymentFormValues;
export const commissionPaymentSchema = paymentFormSchema;
export type CommissionPaymentFormValues = PaymentFormValues;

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
