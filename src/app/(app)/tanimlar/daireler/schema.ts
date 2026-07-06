import { z } from "zod";

export const apartmentStatusEnum = z.enum(["MUSAIT", "SATILDI", "REZERVE"]);

export const apartmentSchema = z.object({
  unitNo: z.string().min(1, "Daire no gereklidir."),
  floor: z.number().int("Kat tam sayı olmalıdır."),
  type: z.string().min(1, "Tip gereklidir."),
  orientation: z.string().optional(),
  areaM2: z.number().positive("Alan pozitif olmalıdır."),
  status: apartmentStatusEnum,
});

export type ApartmentFormValues = z.infer<typeof apartmentSchema>;

export const bulkApartmentSchema = z.object({
  prefix: z.string().optional(),
  startNo: z.number().int("Tam sayı olmalıdır.").min(0),
  endNo: z.number().int("Tam sayı olmalıdır.").min(0),
  floor: z.number().int("Kat tam sayı olmalıdır."),
  type: z.string().min(1, "Tip gereklidir."),
  orientation: z.string().optional(),
  areaM2: z.number().positive("Alan pozitif olmalıdır."),
});

export type BulkApartmentFormValues = z.infer<typeof bulkApartmentSchema>;
