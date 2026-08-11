"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { APARTMENT_FEATURES, type ApartmentFeature } from "../apartment-features";
import { updateSaleApartmentFeatures } from "./actions";

export function SaleApartmentFeatures({
  saleId,
  initialFeatures,
  canEdit,
}: {
  saleId: string;
  initialFeatures: string[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>(initialFeatures);
  const [isSaving, setIsSaving] = useState(false);

  function toggle(feature: string, checked: boolean) {
    setSelected((prev) =>
      checked ? [...new Set([...prev, feature])] : prev.filter((f) => f !== feature)
    );
  }

  async function handleSave() {
    setIsSaving(true);
    const result = await updateSaleApartmentFeatures(saleId, {
      features: selected as ApartmentFeature[],
    });
    setIsSaving(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Daire özellikleri güncellendi.");
    router.refresh();
  }

  return (
    <section className="card-surface p-4">
      <h2 className="mb-1 font-heading text-sm font-semibold text-primary">
        Daire Özellikleri
      </h2>
      <p className="mb-3 text-xs text-muted-foreground">
        Bu satış sözleşmesine dahil edilen daire özellikleri.
      </p>

      {canEdit ? (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {APARTMENT_FEATURES.map((feature) => {
              const checked = selected.includes(feature);
              return (
                <label key={feature} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(v) => toggle(feature, v === true)}
                  />
                  <span>{feature}</span>
                </label>
              );
            })}
          </div>
          <div className="mt-3">
            <Button onClick={handleSave} disabled={isSaving} loading={isSaving}>
              {isSaving ? "Kaydediliyor..." : "Özellikleri Kaydet"}
            </Button>
          </div>
        </>
      ) : selected.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {selected.map((f) => (
            <Badge key={f} variant="outline">
              {f}
            </Badge>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Özellik seçilmemiş.</p>
      )}
    </section>
  );
}
