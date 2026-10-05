import type { ReactNode } from "react";

// Sözleşme Kartı ödeme tablolarının (Taksit Planı / Tahsilatlar / Komisyon) ORTAK
// çerçevesi: aynı kart, başlık satırı (sağda "Ekle" düğmesi), mobilde yatay
// kaydırma ve isteğe bağlı alt özet. Üç tablo da tek/çok daireli ve ORTAK
// sözleşmelerde birebir aynı görünür.
export function PaymentSection({
  title,
  icon,
  action,
  footer,
  children,
}: {
  title: string;
  icon?: ReactNode;
  action?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="card-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          {icon}
          {title}
        </h2>
        {action}
      </div>
      <div className="overflow-x-auto">{children}</div>
      {footer}
    </section>
  );
}
