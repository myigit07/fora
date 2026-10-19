# Auth ayrıntıları

Çekirdek kurallar CLAUDE.md'dedir. Burası uygulama ayrıntısıdır; **yerinde** güncelleyin.

## NextAuth (`src/lib/auth.ts`)
- NextAuth **v4**, `CredentialsProvider`, JWT strateji, 8 saat `maxAge`. `companyId` + `role`
  callback'lerde JWT/session'a kopyalanır. v4'te `trustHost` yoktur (o Auth.js v5).
- `NEXTAUTH_SECRET` yoksa açılışta THROW eder (güvensiz varsayılana düşmez).
- Sabit `DUMMY_PASSWORD_HASH` bcrypt süresini eşitler → login e-posta keşfine kullanılamaz.
  bcrypt maliyeti `BCRYPT_COST` = 12 (`src/lib/password-policy`); daha düşük maliyetli eski hash'ler
  bir sonraki başarılı girişte 12'ye yükseltilir.
- **İstemci IP'si** `src/lib/client-ip.ts`: `X-Forwarded-For`'un EN SAĞDAKİ değeri, yoksa
  `X-Real-IP`. Önde yalnız Railway edge var (Cloudflare kayıtları DNS only); edge istemcinin
  gönderdiği bu başlıkları değiştirir (staging'de ölçüldü: sahte değer uygulamaya ulaşmıyor). Railway
  önüne proxy (ör. Cloudflare turuncu bulut) konursa bu fonksiyon o proxy'nin başlığına
  (`CF-Connecting-IP`) geçirilmeli. Audit `ipAddress` da buradan gelir.
- **Login rate-limit** `src/lib/login-limits.ts` (yalnız başarısız denemeler sayılır, DB/bcrypt/audit
  işinden ÖNCE kontrol edilir): IP başına 30 / 15 dk; e-posta+IP başına 5 / 15 dk (başarılı giriş
  sıfırlar; üçüncü kişi kurbanı başka IP'den kilitleyemez); e-posta başına (tüm IP'ler) 50 / 60 dk.
  Blok her pencerede bir kez audit'lenir (`reason: rate_limited`, `bucket`).
- `src/lib/rate-limit.ts` bellek içidir: süresi dolan kovalar süpürülür, en fazla 10.000 kova tutulur;
  yeniden deploy'da sıfırlanır ve instance'lar arası paylaşılmaz (tek instance varsayımı).
- `callbackUrl` yalnız `safeCallbackUrl` (`src/lib/safe-redirect.ts`) ile kullanılır: tek `/` ile
  başlayan site içi yol; `//`, `/\`, mutlak URL → `/`.
- Şifre politikası (`passwordPolicyError`, `src/lib/password-policy`): en az 12 karakter, en fazla
  72 bayt, yaygın şifre listesinde olmayan (SecLists NCSC 100k'nın 12+ karakterlik kısmı), en az 5
  farklı karakter, e-posta/ad içermeyen. Şifre yalnız `/admin`'de atanır (oluşturma + güncelleme).
- Her login/logout (başarılı + başarısız, nedeniyle) audit log'a yazılır.

## Sayfa / layout korumaları
- `src/app/(app)/layout.tsx` `getCurrentUser()` → yoksa `redirect("/login")` (tüm uygulama kabuğu).
- `requireUserPage()` / `requirePermissionPage(key)` yalnız sayfalarda; `"use server"` action'da asla
  (action'ın `catch`'i redirect sinyalini yutar — `guards.ts` yorumu). Action'lar
  `requirePermission(key)`, API route'ları `checkPermissionRoute(key)` kullanır (harita:
  `src/lib/permissions.ts`, bkz. CLAUDE.md "Roles").
- `/login` zaten girişli kullanıcıyı `app/login/page.tsx` içinde `getCurrentUser` ile yönlendirir
  (pasifleştirilmiş hesap null döner, döngü olmaz).
- `proxy.ts` (Next 16'da `middleware.ts`'in yeni adı): yalnız JWT-şekli kapısı (`getToken`, jose,
  edge): oturumsuz → `/login`; rolün açamayacağı sayfa (`pagePermissionFor` + `can`, JWT'deki rol)
  → `homeFor(role)` (SATIS → `/satislar`) — yalnız erken yönlendirme, asıl kontrol sayfadadır;
  `/admin*`, `/api/admin*` doğrudan geçer; oturumsuz açık yollar yalnızca `/login`, `/api/auth*`,
  `/api/health`, `/robots.txt` ve `/api/whatsapp*` (Twilio imzasıyla korunur). `/hakkinda` dahil
  diğer her sayfa oturum ister. Prisma veya native
  modül import ederse Turbopack "could not convert import.meta.url to filepath" ile çöker.

## Admin paneli
- Ayrıntı: `.claude/rules/admin.md`.
