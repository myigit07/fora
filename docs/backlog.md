# Bekleyen işler (kullanıcıyla anlaşılmış, başlanmamış)

Tamamlanan maddeyi silin; geçmiş tutmayın.

- **Her production merge öncesi (kalıcı kontrol):** PDF metin katmanını doğrula —
  `npm run test:pdf-text` (pdftotext gerekir) geçmeli.
- **Twilio Sandbox yerine production WhatsApp numarası** (onaylı gönderici); webhook
  `https://app.forapp.online/api/whatsapp` (POST), `TWILIO_WHATSAPP_NUMBER` güncellenir.
- **Gerçek veriden önce yedekleme:** production için zamanlanmış yerel `pg_dump` kuruldu (her gün,
  son 14 gün + son 8 pazar saklanır; yalnız yerel PC'de, Railway'e geçici proxy ile bağlanır).
  Kalan riskler: tek makine, site dışı (off-site) kopya yok; geri yükleme yalnız `pg_restore --list`
  ile doğrulandı, gerçek bir veritabanına geri yükleme testi yapılmadı (Hobby'de Railway yedeği yok).
- **Railway'de servis bölgesi değiştirilince volume önce boş oluşturulabiliyor**; içeriğin sonradan
  kopyalanıp kopyalanmadığı doğrulanmadı. Bölge değişiminden önce volume içeriği yedeklenmeli.
- **Eski kaynakların temizliği** (her silme ayrı onayla):
  - production: eski `Postgres-2YWH` servisi (sfo) ve volume'ü `postgres-volume-BdqE` — 2026-10-18'de
    hâlâ çalışıyordu; gece yedeklerinin (`FORA-prod-backup` zamanlanmış görevi) düzenli çalıştığı
    doğrulanınca silinecek
  - staging `Postgres-EU` üzerindeki yerel geliştirme TCP proxy'si (`405d3838…`, 2026-10-15):
    gerek kalmayınca kapatılmalı (yerel `.env` `DATABASE_URL` bu proxy'yi kullanıyor)
- **Tanıtım sitesini indekslemeye açma** (`fora-site`, `SITE_INDEXABLE=true`): yalnızca yer tutucular
  (müşteri yorumları/istatistikler, paket içerikleri, sosyal bağlantılar) ve gerçek müşteri
  görüşleri hazır olduktan sonra (yasal sayfalar 2026-10-29'dan beri yayında).
- **Excel içe aktarma para birimi EUR'a sabit:** `satislar/ice-aktar` şablonunda para birimi sütunu
  yok, tüm tutarlar EUR kabul edilir (sözleşme `currency` varsayılanı). Diğer para birimli
  sözleşmeler için sütun + kur kilidi eklenmeli (`.claude/rules/money-currency.md`).
- Staging'de iptal edilmiş sözleşmede ve başka firmanın sözleşmesinde para birimi değiştirme reddi
  gerçek kayıtla denenmeli (birim testi `test:currency-change` var; uçtan uca deneme yapılmadı).
- reconcile:reports referansı (staging): 911.458,24 / 341.352,36 / kur farkı 196,26 / 570.302,14 (test kayıtları 2026-0001..0006 dahil).
- **"Toplam Gelir" → "Toplam Satış Fiyatı" adlandırması, kalan yerler.** Genel Bakış özet kartı
  değişti; kalan: `app/(app)/dashboard-client.tsx` "Proje Bazlı Özet" tablo başlığı ve varsa rapor
  etiketleri (`grep -rn "Toplam Gelir" src`). Yalnız etiket — `totalRevenueEur` ve hesabı aynı
  kalır. Kapsamı önce kullanıcıyla teyit edin.
- **Claude araç dosyalarını repodan çıkarma.** Hedef: deploy edilen repoda Claude'a ait dosya
  olmasın; skill'ler global `~/.claude/skills`'te. Bugün `.claude/skills/**` (~165 ECC dosyası) ve
  `.claude/settings.local.json` İZLENİYOR ve production'a gidiyor. **Muaf (repoda kalır):** `CLAUDE.md` ve `.claude/rules/*.md` (proje bağlam kuralları).
  Not: `src/app/(app)/raporlar/agents-report-tab.tsx` gerçek uygulama kodudur (grep yanlış pozitifi).
- **Şirket başına kullanıcı (koltuk) sınırı** — fiyat katmanlarına bağlı; tek kullanıcı oluşturma
  yolu olan `/admin` `createUserAction`'da uygulanmalı.
- **`Sale.contractId` NOT NULL + sözleşmesiz-satış fallback temizliği.** Her satış artık
  sözleşmeye sarılı, ama şema hâlâ nullable (`prisma/schema.prisma`) ve ~12 yerde
  `contractId ? /sozlesmeler/… : "/satislar"` türü fallback var (ör. `header-search.tsx`,
  `musteriler-client.tsx`, `dashboard-client.tsx`, `list-data.ts`, `sale-filters.ts`
  `contractId: null` dalı, `duzenle/page.tsx`). Sıra: önce staging DB'de null-contract satış
  kalmadığını salt-okunur doğrula → migration ile NOT NULL → fallback'leri ve
  `.claude/rules/satislar-sozlesmeler.md`'deki "null-contract" notlarını kaldır.
- **Global `<main>`'den `overflow-y-auto` kaldırma** (sticky'yi uygulama genelinde düzeltir) — ayrı
  karar.
- Komisyon ödemesi toplamı Komisyon tutarını aşabiliyor (Kalan eksiye düşüyor); Sözleşme Kartı ve Acente Kartı'nda engellemeyen bir uyarı eklenmeli.
- İzlenmeyen `brag-output*/` klasörleri (`.git/info/exclude` ile git'ten gizli) `npm run lint`'e
  giriyor (`render.cjs` hata veriyor); `eslint.config.mjs` `globalIgnores`'a eklenmeli ya da
  klasörler silinmeli.
- **Sessiz `catch {}` R2 silmeleri `deleteFileBestEffort`'a geçmeli** (hata log'a özetle düşsün):
  `musteriler/actions.ts` (fotoğraf/pasaport değiştir-kaldır), `emlakcilar/actions.ts` (imza
  sirküleri değiştir-kaldır), `daireler/actions.ts` (plan değiştir, oluşturma geri alma).
- **Alıcı/sözleşme silme eklenirse R2 temizliği:** `GeneratedContract` / `SignedContractUpload` satırları
  cascade ile silinir ama `fileKey` nesneleri R2'de kalır; silme yolu önce anahtarları toplayıp DB
  silmesinden sonra `deleteFileBestEffort` ile silmeli.
- **@react-pdf/renderer'ın pdfkit çatalı bakımsız** (`@react-pdf/pdfkit`): react-pdf 4.8.0 upstream
  `pdfkit`e geçti. Yükseltme ayrıca değerlendirilecek — `test:pdf-text` + görsel karşılaştırma ve
  `TEXT_LH` / font önbelleği (`ensurePdfFontsReady`) davranışı yeniden doğrulanmalı.
- **R2 anahtarlarında şirket öneki eksik:** müşteri dosyaları `companies/<companyId>/…` altına taşındı;
  daire planı (`apartments/…`), acente imza sirküleri (`agents/…`) ve üretilen sözleşmeler aynı
  desene geçirilmeli (yalnız yeni yüklemeler; eski nesneler saklı anahtarla okunmaya devam eder).
- **Prisma 8 ana sürüm yükseltmesi değerlendirmesi** (şu an 7.8): `npm audit --omit=dev`'te kalan
  bulguların çoğu Prisma CLI zincirinden (`prisma`, `@prisma/config`, `@prisma/dev`, `hono`,
  `@hono/node-server`, `valibot`, `mysql2`, `deepmerge-ts`, `fast-uri`) geliyor; yükseltme bunları da
  kapatır. Kontrol listesi: sürüm notlarındaki kırıcı değişiklikler, `@prisma/adapter-pg` ve
  `partialIndexes` önizleme özelliği, `prisma.config.ts`, üretilen istemci yolu (`src/generated/prisma`),
  `prisma migrate deploy` başlangıç komutu; geçici DB'de tüm migration'lar + `reconcile:reports` + tüm `test:*`.
