# Alan adları, DNS ve e-posta (forapp.online)

Yerinde güncelleyin; geçmiş tutmayın.

## Düzen
| Host | Ne | Railway |
|---|---|---|
| `https://forapp.online` | Tanıtım sitesi (ayrı repo `myigit07/fora-site`, `main`) | proje `gentle-generosity`, production, servis `fora-site` |
| `https://www.forapp.online` | 301 → `https://forapp.online` (yol + sorgu korunur; site `server.mjs`) | `fora-site` |
| `https://app.forapp.online` | FORA uygulaması (production) | servis `fora`, `master` dalı |
| `https://fora-staging.up.railway.app` | Uygulama staging | servis `fora`, staging ortamı, `staging` dalı |

- Site, eski uygulama bağlantılarını taşır: `forapp.online/login` ve `/login/*` → 301
  `https://app.forapp.online/login…` (sorgu korunur).
- Production `NEXTAUTH_URL=https://app.forapp.online`. Değişirse giriş/callback adresleri ve WhatsApp
  imza doğrulaması (`.claude/rules/whatsapp.md`) birlikte değişir; oturum çerezleri host'a bağlıdır
  (domain ayarı yok) → host değişimi herkesi bir kez çıkışa düşürür.
- Site `SITE_INDEXABLE` değişkeni açılana kadar noindex'tir (site README'si). Uygulama ise **asla**
  indekslenmez (CLAUDE.md "Deployment").

## Cloudflare DNS (zone `forapp.online`)
Tüm web kayıtları **DNS only (gri bulut)** kalmalı — Railway sertifikayı kendisi alır; proxy açılırsa
sertifika/doğrulama bozulabilir.

| Kayıt | Hedef |
|---|---|
| CNAME `forapp.online` (apex, düzleştirilmiş) | `fora-site` servisinin Railway hedefi |
| CNAME `www` | `fora-site` servisinin Railway hedefi |
| CNAME `app` | `fora` servisinin Railway hedefi |
| TXT `_railway-verify`, `_railway-verify.www`, `_railway-verify.app` | Railway alan adı doğrulaması |
| MX ×3, TXT SPF, TXT `cf2024-1._domainkey` (DKIM) | Cloudflare Email Routing (Cloudflare yönetir, "Locked") |

Güncel hedef değerleri: `railway domain list --service <servis> --environment production` ve
`railway domain status <host> …`.

## E-posta
- İletişim adresi **`info@forapp.online`** (site footer'ı, mobil menü ve Demo butonları).
- Cloudflare **Email Routing** ile bir hedef kutuya iletilir (hedef adres yalnızca Cloudflare
  panelinde tutulur; repoya yazılmaz). Yönlendirme doğrulandı ve çalışıyor (test postası iletildi).
  Catch-all kapalıdır — başka adreslere gelen posta düşer.
- Gönderme (SMTP) yok; yalnızca gelen posta yönlendirmesi.
