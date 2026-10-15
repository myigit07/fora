# Auth ayrıntıları

Çekirdek kurallar CLAUDE.md'dedir. Burası uygulama ayrıntısıdır; **yerinde** güncelleyin.

## NextAuth (`src/lib/auth.ts`)
- NextAuth **v4**, `CredentialsProvider`, JWT strateji, 8 saat `maxAge`. `companyId` + `role`
  callback'lerde JWT/session'a kopyalanır. v4'te `trustHost` yoktur (o Auth.js v5).
- `NEXTAUTH_SECRET` yoksa açılışta THROW eder (güvensiz varsayılana düşmez).
- Sabit `DUMMY_PASSWORD_HASH` bcrypt süresini eşitler → login e-posta keşfine kullanılamaz.
- Login denemesi rate-limit: `src/lib/rate-limit.ts`, e-posta başına 5 deneme / 15 dk (bellek içi,
  tek instance).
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
