# Geliştirme makinesini staging DB'ye bağlama

Güvenlik kuralları CLAUDE.md'dedir (seed/reset yasağı, migration disiplini). Bu belge yalnız
bağlantı prosedürüdür.

- Railway projesi `gentle-generosity`. Staging DB servisinin adı **`Postgres-EU`** (ortam `staging`).
- **`Postgres-EU-prod` = PRODUCTION veritabanı** (ortam `production`) — URL'sini asla yerel `.env`'e okumayın, geliştirme
  makinesinden dokunmayın.
- Staging DB dışarıdan yalnız **TCP proxy** ile erişilir (`*.proxy.rlwy.net:<port>`); tam URL
  `Postgres-EU` servisinin **`DATABASE_PUBLIC_URL`** değişkenidir. Oradaki düz `DATABASE_URL`
  (`*.railway.internal`) yerelden erişilemez.

## `.env`'i (yeniden) ayarlama
1. Önce `railway status` — CLI son bağlantıyı hatırlar, **production**'a bağlı olabilir. Bağlan:
   `railway link --project <gentle-generosity id> --environment staging --service fora`.
2. `railway variables --service Postgres-EU --environment staging --json` → değeri kullanmadan önce
   `RAILWAY_ENVIRONMENT_NAME=staging` ve `RAILWAY_SERVICE_NAME=Postgres-EU` olduğunu kontrol edin;
   yalnız `DATABASE_URL="…"` satırını yazın (URL/parolayı terminale basmayın; UTF-8, BOM'suz).
3. Salt-okunur doğrulayın: en yeni `_prisma_migrations` satırı = en yeni `prisma/migrations`
   klasörü. Proxy Railway'de kapatılıp açılırsa host/port değişir → 2. adımı tekrarlayın.

## Sık karşılaşılan sorunlar
- Kalıntı `DATABASE_URL=file:…` (SQLite dönemi) → her DB sayfası 500 (pg adapter `ECONNREFUSED`).
- Önceki oturumdan kalan `next dev` 3000 portunu eski `.env` ile tutuyorsa yeni `npm run dev`
  sessizce 3001'e geçip çıkar ve 3000'e giden istekler eski sunucuya düşer.
