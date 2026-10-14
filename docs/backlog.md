# Bekleyen işler (kullanıcıyla anlaşılmış, başlanmamış)

Tamamlanan maddeyi silin; geçmiş tutmayın.

- **Her production merge öncesi (kalıcı kontrol):** PDF metin katmanını doğrula —
  `npm run test:pdf-text` (pdftotext gerekir) geçmeli.
- **staging → master sürümü.** Fark büyük (60+ commit, 4+ migration). Önce production DB yedeği,
  staging/production ortam değişkeni karşılaştırması; `TZ=Europe/Istanbul` sürümle birlikte
  production'a eklenir. Gerçek veriden önce SATIS rolünün geçici geniş erişimi gözden geçirilmeli.
- **Twilio Sandbox yerine production WhatsApp numarası** (onaylı gönderici); webhook
  `https://app.forapp.online/api/whatsapp` (POST), `TWILIO_WHATSAPP_NUMBER` güncellenir.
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
- **`whatsapp-notify.ts` geçici `[whatsapp-notify]` debug izlemesini kaldır** (dosyada TODO).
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
