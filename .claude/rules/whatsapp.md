---
paths:
  - "src/lib/whatsapp-*.ts"
  - "src/lib/notification-templates.ts"
  - "src/app/api/whatsapp/**"
---

# WhatsApp assistant & notifications

Update IN PLACE; no history.

## Webhook (`src/app/api/whatsapp/route.ts`)
- Verifies `X-Twilio-Signature` (`twilio.validateRequest`) against exactly
  `${NEXTAUTH_URL}/api/whatsapp`, not `req.url`. Twilio's webhook URL must therefore equal it
  (production: `https://app.forapp.online/api/whatsapp`, POST); a mismatch → 403.
- The sender phone (Twilio `From` minus `whatsapp:`) must match a `WhatsAppAuthorization.phoneNumber`
  exactly. Numbers are registered only in `/admin` › company › WhatsApp numbers, format
  `+905xxxxxxxxx` (no spaces/leading 0), role FINANS or YONETICI. If the table has rows, an unmapped
  number gets an explicit "unauthorized" reply. If the table is EMPTY, the route falls back to legacy
  single-tenant mode gated by `WHATSAPP_AUTHORIZED_NUMBERS` and returns an **empty reply** (200, no
  message) to any other sender — looks like "the bot is silent".
- **Twilio Sandbox** (current number): the webhook is set under Twilio Console › Messaging › Try it
  out › Send a WhatsApp message › **Sandbox settings › "When a message comes in"** (not on a phone
  number's config). Each phone must join the sandbox with the `join <code>` message; participation
  expires after ~72 h of inactivity → re-send the join code. If Twilio receives messages but never
  calls the app (no `/api/whatsapp` in Railway HTTP logs, no Twilio alert), check that field first.
- Errors after the signature check never become a 500 or a raw message: the route answers 200 with
  `WHATSAPP_FALLBACK_MESSAGE` (`whatsapp-ai.ts`) and logs only `errorSummary`. The assistant does the
  same, and a failing tool returns a generic `{ hata }` to the model.

## Assistant (`src/lib/whatsapp-ai.ts`)
- Runs `anthropic.beta.messages.toolRunner` (model `claude-sonnet-5`) over READ-ONLY tools: sales /
  collection / project summaries, installment schedule, overdue & top customers, apartment
  availability, sales forecast, YoY.
- The agent commission tool is offered ONLY to FINANS/YONETICI numbers and is withheld from `role:
  null` (legacy) numbers.
- Data comes from `loadSalesForReports` + `raporlar/aggregations.ts`. Bare `YYYY-MM-DD` dates are
  Istanbul days (`parseRangeStart/End`).
- `WhatsAppAuthorization.role` is FINANS/YONETICI only — never SATIS — so the bot can't leak
  commission. This is independent of the app-login SATIS role.

## Notifications (`whatsapp-notify.ts`, `notification-templates.ts`, `whatsapp-welcome.ts`)
- Sale / collection / cancellation / commission events fan out to the company's FINANS/YONETICI
  numbers.
- Gated by `NotificationSetting` (missing row = enabled).
- NEVER throws; missing Twilio env = silent no-op.
- Logs: only Twilio rejections, as `[whatsapp-notify] <event> gönderilemedi (***NNN)` with
  `maskPhone` + `errorSummary` (`src/lib/log-safe.ts`) — never the full number or the message body.
