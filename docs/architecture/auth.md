# Auth ayrıntıları

Çekirdek kurallar CLAUDE.md'dedir. Burası uygulama ayrıntısıdır; **yerinde** güncelleyin.

## NextAuth (`src/lib/auth.ts`)
- NextAuth **v4**, `CredentialsProvider`, JWT strateji. `companyId` + `role` callback'lerde
  JWT/session'a kopyalanır. v4'te `trustHost` yoktur (o Auth.js v5).

## Oturum ömrü ve iptali (`src/lib/session-policy.ts`, `src/lib/session.ts`)
- **Kayan süre (ölçüldü):** v4 her `/api/auth/session` çağrısında JWT'yi yeni `exp` (şimdi + 8 sa) ve
  yeni `jti` ile yeniden üretip cookie'yi uzatır; sayfa/RSC istekleri uzatmaz. `jwt.maxAge` ayrıca
  verilmezse girişte basılan token'ın kendi `exp`'i 30 gündür (yalnız cookie 8 sa'te düşer) — bu
  yüzden `session.maxAge` ve `jwt.maxAge` ikisi de `SESSION_IDLE_SECONDS` (8 sa).
- **Mutlak ömür:** girişte JWT'ye `authTime` yazılır, tazelemede değişmez; girişten
  `SESSION_ABSOLUTE_SECONDS` (12 sa) sonra token hem `proxy.ts`'te (yalnız claim) hem
  `getCurrentUser`'da reddedilir (`validSessionClaims`).
- **Tüm cihazlar:** JWT'deki `sv` = girişteki `users.session_version`. Şifre değişikliği,
  pasifleştirme ve /admin "Tüm oturumları sonlandır" bunu +1 yapar → kullanıcının bütün oturumları
  biter (yeniden giriş hemen mümkün; pasifleştirmede tekrar aktif etmek eski oturumu diriltmez).
- **Tek cihaz (çıkış):** her girişte rastgele `sid` claim'i; NextAuth `events.signOut` bu `sid`'i
  `user_session_revocations`'a yazar (`expiresAt` = giriş + mutlak ömür, sonra her çıkışta silinir).
  NextAuth'un kendi `jti`'si her tazelemede değiştiği için kullanılamaz. Çoklu cihaz serbesttir.
- **Tek sorgu:** `getCurrentUser` token'ı `getToken` ile çözer ve kontrolleri mevcut kullanıcı
  sorgusunun `where`'ine katar (`isActive`, `sessionVersion`, `sessionRevocations: { none: { sid } }`)
  — ek sorgu yok. Bu claim'ler olmadan basılmış (eski) token'lar reddedilir: herkes bir kez yeniden
  giriş yapar.
- **`/api/auth/session`:** tazelemede `jwt` callback aynı `loadSessionUser` kontrolünü yapar; geçersiz
  token'da `SessionRevokedError` atar → NextAuth `{}` (oturumsuz) döner ve cookie'yi siler (ad /
  e-posta / rol dönmez). NextAuth `logger.error` yalnız kod + `errorSummary` yazar; bu hata loglanmaz.
- `NEXTAUTH_SECRET` yoksa açılışta THROW eder (güvensiz varsayılana düşmez).
- Sabit `DUMMY_PASSWORD_HASH` bcrypt süresini eşitler → login e-posta keşfine kullanılamaz.
  bcrypt maliyeti `BCRYPT_COST` = 12 (`src/lib/password-policy`); daha düşük maliyetli eski hash'ler
  bir sonraki başarılı girişte 12'ye yükseltilir.
- **İstemci IP'si** `src/lib/client-ip.ts` (tek kaynak: login/admin limitleri, audit `ipAddress`,
  audit metadata). Railway'in yapısı (staging'de başlık sondası + Railway HTTP log `srcIp` ile
  ölçüldü): edge istemcinin gönderdiği `X-Forwarded-For` / `X-Real-IP`'yi atar, gördüğü bağlantıyı
  `X-Real-IP`'ye ve XFF'nin EN SOLUNA yazar; ardından Railway'in iç hop'u kendi (değişen, genel)
  IP'sini SAĞA ekler: `istemci, railway-hop`. Bu yüzden eş = geçerli `X-Real-IP`, yoksa XFF'nin en
  soldaki değeri — en sağdaki asla. **Turuncu bulutta (app.forapp.online, production'da ölçüldü)
  Railway edge Cloudflare'i tanıyıp gerçek ziyaretçiyi kendisi çözer:** HTTP log `srcIp` ve
  `X-Real-IP` ziyaretçidir, Cloudflare edge'i değil — yani eş zaten gerçek istemcidir ve aşağıdaki
  kapı bugün devreye girmez. Yedek kapı: **eş Cloudflare'in yayımlanmış aralığındaysa** geçerli
  `CF-Connecting-IP` istemci IP'sidir (Railway bir gün edge'i eş olarak verirse); değilse (DNS only,
  ya da Cloudflare'i atlayıp doğrudan Railway'e gelen istek) `CF-Connecting-IP` yok sayılır ve eş
  kullanılır. Gri bulutta istemcinin uydurduğu `CF-Connecting-IP` işe yaramaz (ölçüldü).
  Aralık listesi dosyada sabittir (cloudflare.com/ips); eksik kalan yeni bir aralık yalnız o
  edge'den gelenlerin Cloudflare IP'siyle kovalanması demektir, sahte başlığa güven değil.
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
- Her login/logout (başarılı + başarısız, nedeniyle) audit log'a yazılır; oturum sonlandırma
  `SESSIONS_REVOKED`, şifre değişikliği `PASSWORD_CHANGED` (`sessionsEnded: true`, maskeli IP).

## Sayfa / layout korumaları
- `src/app/(app)/layout.tsx` `getCurrentUser()` → yoksa `redirect("/login")` (tüm uygulama kabuğu).
- `requireUserPage()` / `requirePermissionPage(key)` yalnız sayfalarda; `"use server"` action'da asla
  (action'ın `catch`'i redirect sinyalini yutar — `guards.ts` yorumu). Action'lar
  `requirePermission(key)`, API route'ları `checkPermissionRoute(key)` kullanır (harita:
  `src/lib/permissions.ts`, bkz. CLAUDE.md "Roles").
- `/login` zaten girişli kullanıcıyı `app/login/page.tsx` içinde `getCurrentUser` ile yönlendirir
  (pasifleştirilmiş hesap null döner, döngü olmaz).
- `proxy.ts` ayrıca her istekte nonce'lu CSP'yi üretir (`src/lib/csp.ts`; istek başlığına `x-nonce` +
  CSP, yanıta CSP — `/admin*` ve açık yollar dahil her yanıtta).
- `proxy.ts` (Next 16'da `middleware.ts`'in yeni adı): yalnız JWT-şekli kapısı (`getToken`, jose,
  edge): oturumsuz, oturum claim'leri eksik ya da mutlak ömrü dolmuş → `/login`; rolün açamayacağı sayfa (`pagePermissionFor` + `can`, JWT'deki rol)
  → `homeFor(role)` (SATIS → `/satislar`) — yalnız erken yönlendirme, asıl kontrol sayfadadır;
  `/admin*`, `/api/admin*` doğrudan geçer; oturumsuz açık yollar yalnızca `/login`, `/api/auth*`,
  `/api/health`, `/robots.txt` ve `/api/whatsapp*` (Twilio imzasıyla korunur). `/hakkinda` dahil
  diğer her sayfa oturum ister. Prisma veya native
  modül import ederse Turbopack "could not convert import.meta.url to filepath" ile çöker.

## Admin paneli
- Ayrıntı: `.claude/rules/admin.md`.
