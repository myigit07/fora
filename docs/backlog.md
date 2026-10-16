# Bekleyen işler (kullanıcıyla anlaşılmış, başlanmamış)

Tamamlanan maddeyi silin; geçmiş tutmayın.

- **Her production merge öncesi (kalıcı kontrol):** PDF metin katmanını doğrula —
  `npm run test:pdf-text` (pdftotext gerekir) geçmeli.
- **staging → master sürümü.** Fark büyük (60+ commit, 4+ migration). Önce production DB yedeği,
  staging/production ortam değişkeni karşılaştırması; `TZ=Europe/Istanbul` sürümle birlikte
  production'a eklenir. Gerçek veriden önce SATIS rolünün geçici geniş erişimi gözden geçirilmeli.
- **Twilio Sandbox yerine production WhatsApp numarası** (onaylı gönderici); webhook
  `https://app.forapp.online/api/whatsapp` (POST), `TWILIO_WHATSAPP_NUMBER` güncellenir.
- **Gerçek veriden önce yedekleme:** production için zamanlanmış yerel `pg_dump` kuruldu (her gün,
  son 14 gün + son 8 pazar saklanır; yalnız yerel PC'de, Railway'e geçici proxy ile bağlanır).
  Kalan riskler: tek makine, site dışı (off-site) kopya yok; geri yükleme yalnız `pg_restore --list`
  ile doğrulandı, gerçek bir veritabanına geri yükleme testi yapılmadı (Hobby'de Railway yedeği yok).
- **Railway'de servis bölgesi değiştirilince volume önce boş oluşturulabiliyor**; içeriğin sonradan
  kopyalanıp kopyalanmadığı doğrulanmadı. Bölge değişiminden önce volume içeriği yedeklenmeli.
- **railway.json ayarları artık Railway servis ayarlarında (yapıldı):** builder, start komutu,
  healthcheck ve restart politikası `fora` servisine (production + staging) girildi; `railway.json`
  staging'den kaldırıldı, production'daki kopya bir sonraki master sürümüyle gider.
- **Eski kaynakların temizliği** (her silme ayrı onayla):
  - production: eski `Postgres-2YWH` servisi (sfo) ve volume'ü `postgres-volume-BdqE` — gece
    yedeklerinin düzenli çalıştığı doğrulandıktan sonra silinecek (plan: 2026-10-18)
  - bağlı olmayan postgres volume'leri (sfo): `postgres-volume-avY3` (staging; eski staging
    `Postgres` servisi 2026-10-16'da silindi), `postgres-volume-A4r_` (production) ve
    `postgres-volume` (staging) — silme onaylı, Railway panelinden yapılacak
  - staging `Postgres-EU` üzerindeki yerel geliştirme TCP proxy'si (`405d3838…`, 2026-10-15):
    gerek kalmayınca kapatılmalı (yerel `.env` `DATABASE_URL` bu proxy'yi kullanıyor)
- **Tanıtım sitesini indekslemeye açma** (`fora-site`, `SITE_INDEXABLE=true`): yalnızca yer tutucular
  (müşteri yorumları/istatistikler, paket içerikleri, sosyal bağlantılar), Gizlilik + Kullanım
  Koşulları sayfaları ve gerçek müşteri görüşleri hazır olduktan sonra.
- **Excel içe aktarma para birimi EUR'a sabit:** `satislar/ice-aktar` şablonunda para birimi sütunu
  yok, tüm tutarlar EUR kabul edilir (sözleşme `currency` varsayılanı). Diğer para birimli
  sözleşmeler için sütun + kur kilidi eklenmeli (`.claude/rules/money-currency.md`).
- Master merge öncesi: iptal edilmiş sözleşmede ve başka firmanın sözleşmesinde para birimi değiştirme reddi gerçek kayıtla denenmeli.
- reconcile:reports referansı (staging): 911.458,24 / 341.352,36 / kur farkı 196,26 / 570.302,14 (test kayıtları 2026-0001..0006 dahil).
- **"Toplam Gelir" → "Toplam Satış Fiyatı" adlandırması, kalan yerler.** Genel Bakış özet kartı
  değişti; kalan: `app/(app)/dashboard-client.tsx` "Proje Bazlı Özet" tablo başlığı ve varsa rapor
  etiketleri (`grep -rn "Toplam Gelir" src`). Yalnız etiket — `totalRevenueEur` ve hesabı aynı
  kalır. Kapsamı önce kullanıcıyla teyit edin.
- **Claude araç dosyalarını repodan çıkarma.** Hedef: deploy edilen repoda Claude'a ait dosya
  olmasın; skill'ler global `~/.claude/skills`'te. Bugün `.claude/skills/**` (~165 ECC dosyası) ve
  `.claude/settings.local.json` İZLENİYOR ve production'a gidiyor. İzlenmeyen ama `git add .`
  ile sızabilecekler: `.agents/`, `skills-lock.json`, `.claude/skills/brag-slim` (MUTLAK yerel yollu
  symlink). **Muaf (repoda kalır):** `CLAUDE.md` ve `.claude/rules/*.md` (proje bağlam kuralları).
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
- İzlenmeyen `brag-output-*/render.cjs` dosyası `npm run lint`'te hata veriyor; `brag-output*` klasörleri
  lint'ten hariç tutulmalı (eslint ignores) ya da klasörler silinmeli.
- **Sessiz `catch {}` R2 silmeleri `deleteFileBestEffort`'a geçmeli** (hata log'a özetle düşsün):
  `musteriler/actions.ts` (fotoğraf/pasaport değiştir-kaldır), `emlakcilar/actions.ts` (imza
  sirküleri değiştir-kaldır), `daireler/actions.ts` (plan değiştir, oluşturma geri alma).
- **Server action'lar uygulama içindeki kullanıcıya ham `e.message` döndürüyor** (`{ error: e instanceof
  Error ? e.message : … }` kalıbı, ör. `tanimlar/*/actions.ts`): Prisma/SDK ayrıntısı ekrana çıkabilir;
  bilinen hatalar dışında genel mesaj + `errorSummary` log'u.
- **Alıcı/sözleşme silme eklenirse R2 temizliği:** `GeneratedContract` / `SignedContractUpload` satırları
  cascade ile silinir ama `fileKey` nesneleri R2'de kalır; silme yolu önce anahtarları toplayıp DB
  silmesinden sonra `deleteFileBestEffort` ile silmeli.
