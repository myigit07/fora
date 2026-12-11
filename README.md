# FORA

**A multi-tenant SaaS finance portal for real estate developers, with a Claude-powered WhatsApp assistant.**

FORA helps construction companies manage apartment sales from contract to final payment: payment plans, collections in several currencies, agent commissions and management reports. Managers can also ask questions about their data on WhatsApp and get answers from an AI assistant.

🌐 Live: [forapp.online](https://forapp.online) · Status: live and in active development · The user interface is in Turkish.

---

## Why I built it

I worked as a finance officer at a construction company. Sales, installments and collections in TRY, EUR and USD were tracked in linked Excel files. It worked, but it was fragile: one wrong formula or a missed exchange rate and the reports no longer matched. FORA turns that process into a single system with clear rules.

## How it was built

FORA was built with an **AI-assisted workflow, using Claude Code as the main development tool**. I don't hand-write every line. I define the product, the business rules and the architecture, direct Claude Code, then review, test and fix the result until it works in production.

The repository shows how that workflow is organized:

- [`CLAUDE.md`](CLAUDE.md) holds the project rules for Claude Code: architecture, domain invariants, roles and security rules.
- [`.claude/rules/`](.claude/rules) holds detailed rules per area (sales and contracts, money and currency, WhatsApp, storage, admin and more). They load only when Claude Code works in that area.
- A post-commit hook keeps a code knowledge graph up to date, so Claude Code can navigate the codebase quickly.
- 23 test scripts (`npm run test:*`) check the business rules and security rules after each change.

## Features

- **Contracts and sales:** a contract covers one or more apartments and one or more buyers. A step-by-step wizard creates sales, and Excel import is supported.
- **Payment plans and collections:** installments per apartment or one shared plan per contract. Installment status follows FIFO (first in, first out).
- **Multi-currency:** each contract has one currency with a locked rate. Reports convert to EUR using daily exchange rates from the Central Bank of the Republic of Türkiye (TCMB).
- **Agent commissions:** commissions are calculated only for sales made through an agent, with commission payment tracking.
- **Reports and dashboard:** an overview dashboard and 5 reports, with PDF and Excel export.
- **Documents:** contracts are generated from Word templates, customer statements are produced as PDFs, and signed contracts are stored securely.
- **Roles:** Finance, Manager and Sales roles, controlled by one central permission map.
- **Audit log:** every change, export and sensitive file download is logged.

## WhatsApp AI assistant

Authorized users can ask questions about their company's data on WhatsApp, for example "Which customers have overdue payments?" or "How much did we collect this month?".

- **Built on the Claude API with tool use:** the model can call 11 tools, including sales summary, installment schedule, overdue customers, collection summary, agent commissions, customer balance, sales forecast, historical comparison, project summary, top customers and apartment availability.
- **Data isolation:** every tool reads only the asking user's company data.
- **Twilio webhook security:** every request's signature is verified, and a replayed message is never processed twice.
- **Access control:** access depends on the linked user's current status and role. Deactivating a user cuts WhatsApp access immediately.
- **Cost limits:** 20 messages per hour per phone number and 200 AI questions per day per company.
- **Time limit:** the assistant stops after 5 model calls or 11 seconds, so it always answers within Twilio's webhook timeout.

## Security

- **Multi-tenancy:** every database query is scoped and verified by company.
- **Server-side permissions:** every server action and API route checks its permission on the server. A test fails if any guard is missing.
- **Sessions:** passwords are hashed with bcrypt. Sessions are re-checked against the database and can be revoked on all devices.
- **Login protection:** login is rate-limited by IP address and email.
- **Browser protection:** a strict Content Security Policy is in place.
- **File storage:** uploads go to private Cloudflare R2 storage and are checked by their actual file content. Sensitive files are served only through short-lived links, and every access is logged.

## Tech stack

| Area | Tools |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| Database | PostgreSQL, Prisma 7 |
| Auth | NextAuth.js (credentials, JWT) |
| UI | Tailwind CSS 4, shadcn/ui, Recharts, Framer Motion |
| AI and messaging | Anthropic Claude API (tool use), Twilio WhatsApp Business API |
| Documents | @react-pdf/renderer, docxtemplater, xlsx |
| Storage | Cloudflare R2 (S3-compatible) |
| Hosting | Railway |

## Running locally

Requirements: Node.js 24 and a PostgreSQL database.

```bash
npm install                # also runs prisma generate
cp .env.example .env       # fill in the values; each one is explained in the file
npm run db:migrate         # apply the database migrations
npm run dev                # http://localhost:3000
```

`npm run db:seed` creates demo data. It wipes every table, so run it only on a local database.

## Author

**Mehmethan Yiğit**, Alanya, Türkiye · [LinkedIn](https://www.linkedin.com/in/mehmethan-yi%C4%9Fit-983251293)
