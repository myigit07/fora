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
  exactly. Numbers are registered only in `/admin` › company › Telefon Numaraları, format
  `+905xxxxxxxxx` (no spaces/leading 0), and each is LINKED to a user of that company.
- **Access = the linked user** (`src/lib/whatsapp-access.ts`, checked on EVERY message): served only
  if the user exists, `isActive`, same company and current role ≠ SATIS. Unknown, unlinked or
  inactive/SATIS-linked numbers all get the same `WHATSAPP_UNAUTHORIZED_MESSAGE`. There is no
  env-var fallback (`WHATSAPP_AUTHORIZED_NUMBERS` was removed).
- **Limits** (`src/lib/whatsapp-limits.ts`, `WHATSAPP_LIMITS`), in this order after the signature:
  1. `MessageSid` claimed in `whatsapp_inbound_messages` BEFORE any work — a Twilio retry or a
     replayed signed request (Twilio signatures carry no timestamp) gets an empty 200, no AI call.
     DB, not memory, so it survives redeploys.
  2. Per-number 20 messages/hour (in-memory `rate-limit.ts`; also unknown numbers; a redeploy
     resetting an hourly window is acceptable).
  3. Per-company 200 AI questions per Istanbul day (`whatsapp_daily_usage`, atomic upsert-increment
     right before the AI call — DB so a redeploy can't reset the daily budget).
  A limit notice is sent ONCE per window (per number); further limited messages get an empty TwiML
  reply (Twilio bills every reply). Logged with `maskPhone` only.
- **Answer time:** the reply is synchronous TwiML, so the assistant stops after
  `MAX_TOOL_ITERATIONS` (5) model requests or `ANSWER_TIMEOUT_MS` (11 s, abort + race) — inside
  Twilio's ~15 s webhook timeout — and answers `WHATSAPP_INCOMPLETE_MESSAGE`.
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
- The agent commission tool is offered ONLY when the linked user is CURRENTLY FINANS/YONETICI (role
  read live, so a role change takes effect on the next message).
- Data comes from `loadSalesForReports` + `raporlar/aggregations.ts`. Bare `YYYY-MM-DD` dates are
  Istanbul days (`parseRangeStart/End`).
- A SATIS user can never be linked (admin check) and is never served even if their role changes
  later — the bot can't leak commission.

- **Audit:** one `WHATSAPP_QUESTION` / `WHATSAPP` row per question of a served number — company,
  linked user, masked phone, `outcome` (answered / budget_limited / tool_limit / timeout / error),
  `durationMs`; NEVER the question or answer text. Unknown/unlinked numbers and silent (already
  notified) limit hits write no row; per-number rate limiting is only logged (`maskPhone`).

## Notifications (`whatsapp-notify.ts`, `notification-templates.ts`, `whatsapp-welcome.ts`)
- Sale / collection / cancellation / commission events fan out to the company's numbers whose
  linked user is active and FINANS/YONETICI (`whatsAppNotificationRecipients`).
- Gated by `NotificationSetting` (missing row = enabled).
- NEVER throws; missing Twilio env = silent no-op.
- Logs: only Twilio rejections, as `[whatsapp-notify] <event> gönderilemedi (***NNN)` with
  `maskPhone` + `errorSummary` (`src/lib/log-safe.ts`) — never the full number or the message body.
