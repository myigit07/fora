// Yeni Satış sihirbazı 1. adımı (Sözleşme Bilgileri) için yan etiketli bölüm:
// başlık + açıklama SOLDA (md:col-span-1), alanlar SAĞDA (md:col-span-2) 6
// kolonluk ızgarada — alanlar col-span-3 (yarım) / col-span-full (tam satır)
// ile yerleşir. Bölümler arası ayraç (Separator) üst bileşende. Mobilde tek kolon.
export function StepSection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-3">
      <div>
        <h3 className="font-semibold text-foreground">{title}</h3>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
      </div>
      <div className="grid grid-cols-1 items-start gap-x-4 gap-y-5 sm:grid-cols-6 md:col-span-2">
        {children}
      </div>
    </section>
  );
}
