Here is the full project plan. We are on Step 1. Node.js is now installed. Please start Step 1.

Build a full-stack web application called "Müşteri Finans Portalı (MFP)" — a real estate developer 
finance portal for tracking apartment sales, payment plans, collections, and agent commissions. 
This will be a multi-tenant SaaS product sold to multiple construction companies.

## TECH STACK
- Next.js 14 with App Router and TypeScript
- Prisma ORM with SQLite (development) — schema designed for future PostgreSQL migration
- NextAuth.js for authentication and role management
- Tailwind CSS + shadcn/ui for UI components
- @react-pdf/renderer for PDF generation
- xlsx (SheetJS) for Excel import/export
- Recharts for report charts
- All UI text and labels in Turkish

---

## DATABASE SCHEMA (Prisma)

### companies
- id, name, logo_url, created_at

### users
- id, company_id (FK), name, email, password_hash, role: YONETICI | FINANS | SATIS, is_active, created_at

### projects
- id, company_id (FK), name, description, created_at

### apartments
- id, project_id (FK), unit_no, floor (Int), type (e.g. "2+1"), orientation, area_m2, 
  status: MUSAIT | SATILDI | REZERVE

### customers
- id, company_id (FK), name, nationality, phone, email, notes

### agents (emlakçılar)
- id, company_id (FK), name, firm_name, phone, email, default_commission_rate (Decimal, default 0.15)

### sales
- id, company_id (FK), project_id (FK), apartment_id (FK), customer_id (FK), agent_id (FK, nullable)
- contract_date (DateTime)
- list_price_eur (Decimal) — Liste Fiyatı
- company_discount_eur (Decimal, default 0) — Firma İndirimi (müteahhitten)
- agent_commission_discount_eur (Decimal, default 0) — Komisyon İndirimi (emlakçının kendi komisyonundan yaptığı)
- sale_price_eur (Decimal) — Satış Fiyatı = list_price - company_discount - agent_commission_discount
- commission_rate (Decimal) — copied from agent at time of sale, default 0.15
- commission_amount_eur (Decimal) — Komisyon Tutarı = sale_price × commission_rate
- base_price_eur (Decimal) — Baz Fiyat = sale_price - commission_amount (net to developer)
- extra_works_amount_eur (Decimal, default 0) — Ek İşler (separate tracking)
- notes (String, nullable)
- status: AKTIF | IPTAL
- created_at, created_by (user id)

### installments (Taksit Planı)
- id, sale_id (FK), installment_no (Int), due_date (DateTime), amount_eur (Decimal)

### collections (Tahsilatlar — for the sale price)
- id, sale_id (FK), collection_date (DateTime)
- amount_eur (Decimal) — EUR equivalent collected
- original_amount (Decimal) — actual amount paid
- original_currency (String) — EUR, TRY, USD, GBP, RUB, etc.
- exchange_rate_type: MERKEZ_BANKASI | MANUEL
- exchange_rate (Decimal, nullable) — used when MANUEL or for reference
- payment_method: BANKA | NAKIT
- notes (String, nullable)

### extra_works_collections (Ek İşler Tahsilatları)
- id, sale_id (FK), collection_date (DateTime), amount_eur (Decimal)
- original_amount, original_currency, payment_method: BANKA | NAKIT, notes

### commission_payments (Komisyon Ödemeleri)
- id, sale_id (FK), agent_id (FK), payment_date (DateTime)
- amount_eur (Decimal), payment_method: BANKA | NAKIT, notes

---

## ROLES & PERMISSIONS

YONETICI (Company Owner):
- Read-only access to everything including commission data
- Can view all pages except data entry forms
- Can view all reports

FINANS (Finance Team):
- Full read + write access
- Sees everything including commission amounts
- Can create/edit all records
- Access to all pages

SATIS (Sales Team):
- Can ONLY access the "Müşteri Fişi" (customer receipt) section
- Sees the list of sales with basic info
- Can download/print Customer Receipt PDF
- CANNOT see commission information anywhere
- CANNOT access data entry forms, reports, or settings

---

## PAGES & FEATURES

### 1. Auth
- Login page: email + password
- Server-side session with NextAuth
- Middleware to protect routes based on role
- First-run setup: create company + admin user if no companies exist

### 2. Dashboard (YONETICI + FINANS)
Summary cards at top:
- Total sales count
- Total revenue EUR (sum of sale prices)
- Total collected EUR
- Total remaining receivables EUR
- Total overdue amount EUR (installments past due and not collected)

Below cards:
- Table: per-project summary (project name, sales count, total revenue, collected %, remaining)
- List: last 10 sales added

### 3. Satışlar (Sales List) — YONETICI + FINANS
Table columns: Project, Customer Name, Unit No, Type, Floor, Contract Date, Sale Price EUR, 
Collected %, Remaining Balance EUR, Status
- Filters: project (dropdown), date range, apartment type, agent
- "Yeni Satış Ekle" button → opens sale form (FINANS only)
- Click any row → Sales Detail page

### 4. Yeni Satış / Satış Düzenle Form (FINANS only)
4-tab form:

Tab 1 — Temel Bilgiler:
- Proje (dropdown) 
- Daire (dropdown, loads available apartments after project selected, shows: unit_no + type + floor)
- Müşteri: searchable dropdown + "Yeni Müşteri Ekle" inline option
- Emlakçı: searchable dropdown + "Yeni Emlakçı Ekle" inline option (optional)
- Sözleşme Tarihi (date picker)

Tab 2 — Fiyatlandırma:
All amounts in EUR. Show live calculations as user types.
- Liste Fiyatı → input
- Firma İndirimi → input (developer's own discount)
- Komisyon İndirimi → input (agent's discount from their own commission)
- [AUTO] Satış Fiyatı = Liste Fiyatı - Firma İndirimi - Komisyon İndirimi (read-only, highlighted)
- Komisyon Oranı % → pre-filled from selected agent's default_commission_rate, editable
- [AUTO] Komisyon Tutarı = Satış Fiyatı × Komisyon Oranı (read-only)
- [AUTO] Baz Fiyat = Satış Fiyatı - Komisyon Tutarı (read-only, this is net to developer)
- Ek İşler Tutarı → separate input (tracked separately from main sale)

Tab 3 — Taksit Planı:
- "Taksit Ekle" button adds a row: [Taksit No | Vade Tarihi | Tutar EUR | Sil]
- Show running total of installments at bottom
- Warning banner if total installments ≠ sale price
- Auto-number installments

Tab 4 — Notlar:
- Free text textarea

Form actions: Kaydet (save) / İptal

### 5. Satış Detay Sayfası
Header: Project + Unit No + Customer Name + Status badge
Breadcrumb navigation

Section A — Temel Bilgiler (read-only summary):
Daire No, Kat, M2, Tip, Cephe, Müşteri, Emlakçı, Sözleşme Tarihi

Section B — Fiyat Özeti (read-only):
Liste Fiyatı | Firma İndirimi | Komisyon İndirimi | Satış Fiyatı | Baz Fiyat
Below this (FINANS + YONETICI only): Komisyon Oranı | Komisyon Tutarı
Progress bar: Tahsilat %

Section C — Taksit Planı:
Table: Taksit No | Vade | Tutar | Durum (Ödendi/Bekliyor/Gecikmiş)
Status calculated from collections vs installment due dates

Section D — Tahsilatlar (FINANS can add, all can view):
Table: Tarih | Orijinal Tutar + Kur | EUR Karşılığı | Ödeme Yöntemi | Not
"Tahsilat Ekle" button (FINANS): 
  - Tahsilat Tarihi
  - Para Birimi dropdown (EUR, TRY, USD, GBP, RUB, diğer)
  - Orijinal Tutar
  - Kur Tipi: [Merkez Bankası Kuru / Manuel Kur] — if Manuel, show kur input field
  - EUR Karşılığı (auto-calculated if TRY, manual if EUR)
  - Ödeme Yöntemi: Banka / Nakit
  - Not
Summary: Toplam Tahsilat | Kalan Borç | Vadesi Geçmiş Tutar

Section E — Ek İşler:
Ek İşler Tutarı (from sale) | Toplam Tahsilat | Kalan
"Ek İşler Tahsilatı Ekle" button (FINANS)

Section F — Komisyon (FINANS + YONETICI only, hidden from SATIS):
Total Commission Due | Paid | Remaining
Table of commission payments: Tarih | Tutar | Ödeme Yöntemi | Not
"Komisyon Ödemesi Ekle" button (FINANS)

Section G — Notlar
Free text, editable by FINANS

Action buttons: "Müşteri Fişi PDF İndir" (all roles) | "Düzenle" (FINANS) | "İptal Et" (FINANS)

### 6. Müşteri Fişi PDF
Generate a professional, printable PDF. DO NOT include any commission information.

PDF Layout:
- Header: Company logo (left) + Company name (right)
- Title: "MÜŞTERİ FİŞİ"
- Horizontal rule

Block 1 — Daire ve Sözleşme Bilgileri:
Two-column layout:
Left: Proje Adı, Daire No, Daire Tipi, Kat, M², Cephe
Right: Sözleşme Tarihi, Müşteri Adı, Uyruğu

Block 2 — Fiyat Bilgileri:
Liste Fiyatı: €xxx,xxx
Toplam İndirim: €xxx,xxx (company_discount + agent_commission_discount)
Satış Fiyatı: €xxx,xxx (bold)

Block 3 — Taksit Planı:
Table: # | Vade Tarihi | Taksit Tutarı | Durum
Row color: green if paid, red if overdue, gray if upcoming

Block 4 — Tahsilat Özeti:
Table: Tarih | Tutar (EUR) | Ödeme Yöntemi
Bottom: Toplam Tahsilat | Kalan Borç | Vadesi Geçmiş Borç

Block 5 — Ek İşler (show only if extra_works_amount > 0):
Ek İşler Tutarı | Tahsil Edilen | Kalan

Footer: Generation date + "Bu belge bilgi amaçlıdır."

PDF color theme: dark navy header (#1a2744), white background, subtle borders

### 7. Raporlar Sayfası (YONETICI + FINANS)
Tabs for report categories:

Tab 1 — Satış Raporları:
- Monthly sales count + amount bar chart (with year/month filters)
- Apartment type breakdown pie chart
- Per-project sales summary table
- Excel export button

Tab 2 — Tahsilat & Alacak Raporları:
- Per-project: Total receivable | Collected | Remaining | Overdue (table)
- Monthly upcoming collections (next 12 months, from installment due dates)
- Overdue customers list: Customer | Project | Unit | Overdue Amount EUR
- Year-end monthly cash flow projection chart
- Excel export

Tab 3 — Emlakçı & Komisyon Raporları:
- Per-agent table: Emlakçı | Firma | Satış Adedi | Toplam Satış EUR | Daire Tipleri | Toplam Komisyon | Ödenen | Kalan
- Drill-down: click agent → see their sales list
- Total commission payable vs paid summary
- Excel export

### 8. Tanımlar / Ayarlar (FINANS)
Sub-pages:
- Projeler: CRUD, name + description
- Daireler: CRUD per project, bulk add option (unit_no range, floor, type, orientation, m2)
- Emlakçılar: CRUD (name, firm, phone, email, default commission rate %)
- Kullanıcılar: CRUD for company users (name, email, role, active/inactive) — YONETICI can also view this
- Firma Ayarları: company name, logo upload

### 9. Satış Ekibi View (SATIS role)
- Simple page: searchable list of sales (Customer Name, Project, Unit, Sale Price)
- "Müşteri Fişi İndir" button per row
- No commission data visible anywhere
- No navigation to other sections

---

## MULTI-TENANCY
- Every database query MUST filter by company_id from the session
- Users can only see data belonging to their company
- Middleware to verify company_id on all API routes

---

## EXCEL IMPORT
- Download template button: provides an .xlsx with correct column headers
- Upload & import: parse Excel, show preview table before confirming
- Validation: highlight errors (missing required fields, invalid dates, unknown project/unit names)
- On confirm: create sales + installments in bulk

---

## UI/UX REQUIREMENTS
- Language: Turkish throughout
- Sidebar navigation (collapsible on mobile)
- Color theme: Primary #1a2744 (dark navy), accent #c9a84c (gold) — luxury real estate feel
- All EUR amounts formatted as: € 460.000 (Turkish number format, period as thousands separator)
- Tables with pagination (25 rows default)
- Loading spinners on async operations
- Toast notifications for success/error
- Form validation with Turkish error messages
- Responsive: desktop + tablet primary, mobile secondary

---

## BUILD ORDER
Build in this order:
1. Project setup: Next.js 14 + TypeScript + Tailwind + shadcn/ui + Prisma (SQLite) + NextAuth
2. Database schema + seed data (1 company, 3 users with different roles, 1 project, 5 apartments, 2 agents)
3. Auth: login page + middleware + session
4. Layout: sidebar + header with role-based nav items
5. Tanımlar pages (projects, apartments, agents, users)
6. Satış form (new sale with tabs)
7. Satışlar list + Satış Detay page
8. Collection, extra works, commission payment entry
9. Müşteri Fişi PDF generation
10. Raporlar page with charts
11. Satış Ekibi restricted view
12. Excel import/export
13. Company settings + logo upload

We are starting Step 1 now. After completing Step 1, stop and wait for my confirmation before proceeding to Step 2.