"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form } from "@/components/ui/form";
import { collectionSchema, type CollectionFormValues } from "./schema";
import { createCollection, updateCollection, type SerializedCollection } from "./actions";
import { CollectionFormFields, useCollectionRatePreview } from "./collection-form-fields";

function defaultFormValues(collection?: SerializedCollection): CollectionFormValues {
  if (!collection) {
    return {
      collectionDate: new Date(),
      originalCurrency: "EUR",
      originalAmount: 0,
      exchangeRateType: "MERKEZ_BANKASI",
      exchangeRate: undefined,
      paymentMethod: "BANKA",
      notes: "",
    };
  }
  return {
    collectionDate: collection.collectionDate,
    originalCurrency: collection.originalCurrency,
    originalAmount: collection.originalAmount,
    exchangeRateType: collection.exchangeRateType as CollectionFormValues["exchangeRateType"],
    // Stored value is foreign→EUR; the manual field now expects the market rate
    // (1 EUR = X foreign), so pre-fill its reciprocal. The action re-inverts on
    // save, so editing round-trips without changing the stored value. (Only the
    // MANUEL field is shown; MERKEZ_BANKASI re-fetches TCMB and ignores this.)
    exchangeRate:
      collection.exchangeRate && collection.exchangeRate > 0
        ? 1 / collection.exchangeRate
        : undefined,
    paymentMethod: collection.paymentMethod as CollectionFormValues["paymentMethod"],
    notes: collection.notes ?? "",
  };
}

export function CollectionDialog({
  saleId,
  collection,
  onSaved,
  trigger,
}: {
  saleId: string;
  collection?: SerializedCollection;
  onSaved: (collection: SerializedCollection) => void;
  trigger?: ReactNode;
}) {
  const router = useRouter();
  const isEditMode = !!collection;
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<CollectionFormValues>({
    resolver: zodResolver(collectionSchema),
    defaultValues: defaultFormValues(collection),
  });

  const preview = useCollectionRatePreview(form);

  useEffect(() => {
    if (open) {
      form.reset(defaultFormValues(collection));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function onSubmit(values: CollectionFormValues) {
    setIsSubmitting(true);
    const result = isEditMode
      ? await updateCollection(saleId, collection!.id, values)
      : await createCollection(saleId, values);
    setIsSubmitting(false);

    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success(isEditMode ? "Tahsilat güncellendi." : "Tahsilat eklendi.");
    onSaved(result.collection);
    if (!isEditMode) {
      form.reset(defaultFormValues());
    }
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      {trigger ? (
        <span onClick={() => setOpen(true)}>{trigger}</span>
      ) : (
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          Tahsilat Ekle
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{isEditMode ? "Tahsilatı Düzenle" : "Tahsilat Ekle"}</DialogTitle>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <CollectionFormFields form={form} {...preview} />
              <DialogFooter>
                <Button type="submit" disabled={isSubmitting} loading={isSubmitting}>
                  {isSubmitting ? "Kaydediliyor..." : "Kaydet"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </>
  );
}
