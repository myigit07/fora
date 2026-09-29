import type { ReactNode } from "react";

// 3 sütunlu özet satırları (Tahsilatlar alt toplamı, Ek İşler, Komisyon): etiket
// üstte, değer HEMEN altında (kendi sütununda sola hizalı). Yan yana
// justify-between'de değer bir sonraki sütunun etiketine yapışıyordu.
// Kapsayıcı: <dl className="grid ... gap-x-6 gap-y-1 sm:grid-cols-3">.
export function TotalField({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0 border-b border-border/60 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate font-medium tabular-nums">{value}</dd>
    </div>
  );
}
