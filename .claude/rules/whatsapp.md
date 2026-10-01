---
paths:
  - "src/lib/whatsapp-*.ts"
  - "src/lib/notification-templates.ts"
  - "src/app/api/whatsapp/**"
---

# WhatsApp assistant & notifications

Update IN PLACE; no history.

## Webhook (`src/app/api/whatsapp/route.ts`)
- Verifies `X-Twilio-Signature` (`twilio.validateRequest`) against a URL rebuilt from `NEXTAUTH_URL`,
  not `req.url`.
- The sender phone resolves to a company via `WhatsAppAuthorization`. If that table is empty, it falls
  back to legacy single-tenant mode gated by `WHATSAPP_AUTHORIZED_NUMBERS`.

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
- There is temporary `[whatsapp-notify]` debug tracing (TODO in the file) — see `docs/backlog.md`.
