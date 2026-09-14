-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('YONETICI', 'FINANS', 'SATIS');

-- CreateEnum
CREATE TYPE "ApartmentStatus" AS ENUM ('MUSAIT', 'SATILDI', 'REZERVE');

-- CreateEnum
CREATE TYPE "SaleStatus" AS ENUM ('AKTIF', 'IPTAL');

-- CreateEnum
CREATE TYPE "ExchangeRateType" AS ENUM ('MERKEZ_BANKASI', 'MANUEL');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('BANKA', 'NAKIT');

-- CreateEnum
CREATE TYPE "SalesChannel" AS ENUM ('FIRMA_DIREKT', 'FIRMA_TEMSILCISI_DIREKT', 'ACENTE_ILE');

-- CreateEnum
CREATE TYPE "ExpensePayer" AS ENUM ('ALICI', 'SATICI');

-- CreateEnum
CREATE TYPE "NotificationEventType" AS ENUM ('YENI_SATIS', 'TAHSILAT_EKLENDI', 'SATIS_IPTAL_EDILDI', 'KOMISYON_ODENDI');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT', 'EXPORT', 'IMPORT', 'PDF_GENERATED', 'COLLECTION_ADDED', 'COMMISSION_PAID', 'SALE_CANCELLED', 'LOGO_UPLOADED', 'USER_CREATED', 'USER_DEACTIVATED', 'PASSWORD_CHANGED', 'WHATSAPP_NUMBER_ADDED', 'CONTRACT_GENERATED', 'CONTRACT_CANCELLED');

-- CreateEnum
CREATE TYPE "AuditEntityType" AS ENUM ('SALE', 'CUSTOMER', 'APARTMENT', 'PROJECT', 'AGENT', 'USER', 'COLLECTION', 'INSTALLMENT', 'COMMISSION', 'COMPANY', 'EXTRA_WORKS', 'EXPENSE_ITEM', 'APARTMENT_TYPE', 'FACADE', 'CURRENCY', 'APARTMENT_FEATURE', 'SITE_FEATURE', 'STORE_FEATURE', 'CONTRACT_TEMPLATE', 'GENERATED_CONTRACT', 'CONTRACT');

-- CreateEnum
CREATE TYPE "ContractPaymentEntryMode" AS ENUM ('DAIRE_BAZLI', 'ORTAK');

-- CreateEnum
CREATE TYPE "CommissionSource" AS ENUM ('COMPUTED', 'CONTRACT_DISTRIBUTED');

-- CreateEnum
CREATE TYPE "ContractTemplateType" AS ENUM ('TEKLI', 'TOPLU');

-- CreateTable
CREATE TABLE "companies" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "logo_url" TEXT,
    "address" TEXT,
    "contact_phones" JSONB,
    "contact_emails" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "company_sales_contacts" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "company_sales_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "company_bank_accounts" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "bank_name_branch" TEXT,
    "bank_name" TEXT,
    "branch_name" TEXT,
    "account_name" TEXT,
    "bank_address" TEXT,
    "iban" TEXT NOT NULL,
    "swift" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "company_bank_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "province" TEXT,
    "district" TEXT,
    "neighborhood" TEXT,
    "ada" TEXT,
    "parsel" TEXT,
    "address" TEXT,
    "land_area_m2" DECIMAL(65,30),
    "project_type" TEXT,
    "block_count" INTEGER,
    "planned_completion_date" TIMESTAMP(3),
    "completion_percent" INTEGER NOT NULL DEFAULT 0,
    "construction_status" TEXT,
    "site_features" JSONB,
    "store_features" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "apartments" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "unit_no" TEXT NOT NULL,
    "floor" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "orientation" TEXT,
    "area_m2" DECIMAL(65,30) NOT NULL,
    "net_area_m2" DECIMAL(65,30),
    "bathroom_count" INTEGER,
    "balcony_count" INTEGER,
    "list_price_eur" DECIMAL(65,30),
    "plan_key" TEXT,
    "status" "ApartmentStatus" NOT NULL DEFAULT 'MUSAIT',

    CONSTRAINT "apartments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "apartment_notes" (
    "id" TEXT NOT NULL,
    "apartment_id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "created_by_name" TEXT NOT NULL,

    CONSTRAINT "apartment_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nationality" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "date_of_birth" TIMESTAMP(3),
    "mother_name" TEXT,
    "father_name" TEXT,
    "passport_no" TEXT,
    "passport_country" TEXT,
    "address" TEXT,
    "photo_key" TEXT,
    "passport_pdf_key" TEXT,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_notes" (
    "id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "created_by_name" TEXT NOT NULL,

    CONSTRAINT "customer_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agents" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "firm_name" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "tax_no" TEXT,
    "signature_circular_key" TEXT,
    "legal_address" TEXT,
    "collection_authorized_person" TEXT,
    "commission_rate_note" TEXT,

    CONSTRAINT "agents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_notes" (
    "id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "created_by_name" TEXT NOT NULL,

    CONSTRAINT "agent_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_bank_accounts" (
    "id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "bank_name_branch" TEXT NOT NULL,
    "iban" TEXT NOT NULL,
    "swift" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_bank_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_office_addresses" (
    "id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "label" TEXT,
    "address" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_office_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "apartment_id" TEXT NOT NULL,
    "agent_id" TEXT,
    "sales_rep_id" TEXT,
    "sales_manager_id" TEXT,
    "company_authority_id" TEXT,
    "contract_id" TEXT,
    "contract_date" TIMESTAMP(3) NOT NULL,
    "list_price_eur" DECIMAL(65,30) NOT NULL,
    "company_discount_eur" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "agent_commission_discount_eur" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "sale_price_eur" DECIMAL(65,30) NOT NULL,
    "commission_rate" DECIMAL(65,30) NOT NULL DEFAULT 0.15,
    "commission_amount_eur" DECIMAL(65,30) NOT NULL,
    "base_price_eur" DECIMAL(65,30) NOT NULL,
    "extra_works_amount_eur" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "commission_source" "CommissionSource" NOT NULL DEFAULT 'COMPUTED',
    "sales_channel" "SalesChannel",
    "agency_rep_name" TEXT,
    "delivery_delay_penalty_eur" DECIMAL(65,30),
    "masraf_kim_oder" "ExpensePayer",
    "apartment_features" JSONB,
    "notes" TEXT,
    "status" "SaleStatus" NOT NULL DEFAULT 'AKTIF',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT NOT NULL,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_expense_items" (
    "id" TEXT NOT NULL,
    "sale_id" TEXT,
    "contract_id" TEXT,
    "expense_item" TEXT NOT NULL,
    "payer" "ExpensePayer" NOT NULL,
    "amount_eur" DECIMAL(65,30) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_expense_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "installments" (
    "id" TEXT NOT NULL,
    "sale_id" TEXT,
    "contract_id" TEXT,
    "installment_no" INTEGER NOT NULL,
    "due_date" TIMESTAMP(3) NOT NULL,
    "amount_eur" DECIMAL(65,30) NOT NULL,

    CONSTRAINT "installments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collections" (
    "id" TEXT NOT NULL,
    "sale_id" TEXT,
    "contract_id" TEXT,
    "collection_date" TIMESTAMP(3) NOT NULL,
    "amount_eur" DECIMAL(65,30) NOT NULL,
    "original_amount" DECIMAL(65,30) NOT NULL,
    "original_currency" TEXT NOT NULL,
    "exchange_rate_type" "ExchangeRateType" NOT NULL,
    "exchange_rate" DECIMAL(65,30),
    "payment_method" "PaymentMethod" NOT NULL,
    "notes" TEXT,

    CONSTRAINT "collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "extra_works_collections" (
    "id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,
    "collection_date" TIMESTAMP(3) NOT NULL,
    "amount_eur" DECIMAL(65,30) NOT NULL,
    "original_amount" DECIMAL(65,30) NOT NULL,
    "original_currency" TEXT NOT NULL,
    "payment_method" "PaymentMethod" NOT NULL,
    "notes" TEXT,

    CONSTRAINT "extra_works_collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_payments" (
    "id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "company_id" TEXT,
    "payment_date" TIMESTAMP(3) NOT NULL,
    "amount_eur" DECIMAL(65,30) NOT NULL,
    "payment_method" "PaymentMethod" NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "whatsapp_authorizations" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "phone_number" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'FINANS',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "whatsapp_authorizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_settings" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "event_type" "NotificationEventType" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "company_id" TEXT,
    "user_id" TEXT,
    "user_email" TEXT,
    "user_role" "Role",
    "action" "AuditAction" NOT NULL,
    "entity_type" "AuditEntityType" NOT NULL,
    "entity_id" TEXT,
    "entity_name" TEXT,
    "old_values" JSONB,
    "new_values" JSONB,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_item_types" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expense_item_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "apartment_type_options" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "apartment_type_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "facade_options" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "facade_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "currency_options" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "currency_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "apartment_feature_options" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_ru" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "apartment_feature_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_feature_options" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_ru" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_feature_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_feature_options" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_ru" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_feature_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_templates" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "type" "ContractTemplateType" NOT NULL DEFAULT 'TEKLI',
    "file_key" TEXT NOT NULL,
    "original_file_name" TEXT NOT NULL,
    "uploaded_by_name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "generated_contracts" (
    "id" TEXT NOT NULL,
    "sale_id" TEXT,
    "customer_id" TEXT,
    "contract_id" TEXT,
    "template_id" TEXT,
    "file_key" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "generated_by_name" TEXT NOT NULL,
    "generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "generated_contracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "generated_contract_sales" (
    "id" TEXT NOT NULL,
    "generated_contract_id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,

    CONSTRAINT "generated_contract_sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contracts" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "contract_number" TEXT NOT NULL,
    "contract_date" TIMESTAMP(3) NOT NULL,
    "payment_entry_mode" "ContractPaymentEntryMode" NOT NULL DEFAULT 'DAIRE_BAZLI',
    "negotiated_commission_total_eur" DECIMAL(65,30),
    "cancelled_at" TIMESTAMP(3),
    "cancelled_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_customers" (
    "id" TEXT NOT NULL,
    "contract_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "ownership_percent" DECIMAL(65,30),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_counters" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "last_seq" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contract_counters_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "company_sales_contacts_company_id_user_id_key" ON "company_sales_contacts"("company_id", "user_id");

-- CreateIndex
CREATE INDEX "company_bank_accounts_company_id_idx" ON "company_bank_accounts"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "apartments_project_id_unit_no_key" ON "apartments"("project_id", "unit_no");

-- CreateIndex
CREATE INDEX "apartment_notes_apartment_id_created_at_idx" ON "apartment_notes"("apartment_id", "created_at");

-- CreateIndex
CREATE INDEX "customer_notes_customer_id_created_at_idx" ON "customer_notes"("customer_id", "created_at");

-- CreateIndex
CREATE INDEX "agent_notes_agent_id_created_at_idx" ON "agent_notes"("agent_id", "created_at");

-- CreateIndex
CREATE INDEX "agent_bank_accounts_agent_id_idx" ON "agent_bank_accounts"("agent_id");

-- CreateIndex
CREATE INDEX "agent_office_addresses_agent_id_idx" ON "agent_office_addresses"("agent_id");

-- CreateIndex
CREATE INDEX "sales_contract_id_idx" ON "sales"("contract_id");

-- CreateIndex
CREATE INDEX "sale_expense_items_sale_id_idx" ON "sale_expense_items"("sale_id");

-- CreateIndex
CREATE INDEX "sale_expense_items_contract_id_idx" ON "sale_expense_items"("contract_id");

-- CreateIndex
CREATE INDEX "installments_sale_id_idx" ON "installments"("sale_id");

-- CreateIndex
CREATE INDEX "installments_contract_id_idx" ON "installments"("contract_id");

-- CreateIndex
CREATE INDEX "collections_sale_id_idx" ON "collections"("sale_id");

-- CreateIndex
CREATE INDEX "collections_contract_id_idx" ON "collections"("contract_id");

-- CreateIndex
CREATE INDEX "commission_payments_company_id_idx" ON "commission_payments"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_authorizations_phone_number_key" ON "whatsapp_authorizations"("phone_number");

-- CreateIndex
CREATE UNIQUE INDEX "notification_settings_company_id_event_type_key" ON "notification_settings"("company_id", "event_type");

-- CreateIndex
CREATE INDEX "audit_logs_company_id_idx" ON "audit_logs"("company_id");

-- CreateIndex
CREATE INDEX "audit_logs_user_id_idx" ON "audit_logs"("user_id");

-- CreateIndex
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_idx" ON "audit_logs"("entity_type");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "expense_item_types_company_id_idx" ON "expense_item_types"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "expense_item_types_company_id_name_key" ON "expense_item_types"("company_id", "name");

-- CreateIndex
CREATE INDEX "apartment_type_options_company_id_idx" ON "apartment_type_options"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "apartment_type_options_company_id_name_key" ON "apartment_type_options"("company_id", "name");

-- CreateIndex
CREATE INDEX "facade_options_company_id_idx" ON "facade_options"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "facade_options_company_id_name_key" ON "facade_options"("company_id", "name");

-- CreateIndex
CREATE INDEX "currency_options_company_id_idx" ON "currency_options"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "currency_options_company_id_name_key" ON "currency_options"("company_id", "name");

-- CreateIndex
CREATE INDEX "apartment_feature_options_company_id_idx" ON "apartment_feature_options"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "apartment_feature_options_company_id_name_key" ON "apartment_feature_options"("company_id", "name");

-- CreateIndex
CREATE INDEX "site_feature_options_company_id_idx" ON "site_feature_options"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "site_feature_options_company_id_name_key" ON "site_feature_options"("company_id", "name");

-- CreateIndex
CREATE INDEX "store_feature_options_company_id_idx" ON "store_feature_options"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "store_feature_options_company_id_name_key" ON "store_feature_options"("company_id", "name");

-- CreateIndex
CREATE INDEX "contract_templates_company_id_type_is_active_idx" ON "contract_templates"("company_id", "type", "is_active");

-- CreateIndex
CREATE INDEX "generated_contracts_sale_id_generated_at_idx" ON "generated_contracts"("sale_id", "generated_at");

-- CreateIndex
CREATE INDEX "generated_contracts_customer_id_generated_at_idx" ON "generated_contracts"("customer_id", "generated_at");

-- CreateIndex
CREATE INDEX "generated_contracts_contract_id_generated_at_idx" ON "generated_contracts"("contract_id", "generated_at");

-- CreateIndex
CREATE INDEX "generated_contract_sales_sale_id_idx" ON "generated_contract_sales"("sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "generated_contract_sales_generated_contract_id_sale_id_key" ON "generated_contract_sales"("generated_contract_id", "sale_id");

-- CreateIndex
CREATE INDEX "contracts_company_id_idx" ON "contracts"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "contracts_company_id_contract_number_key" ON "contracts"("company_id", "contract_number");

-- CreateIndex
CREATE INDEX "contract_customers_customer_id_idx" ON "contract_customers"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "contract_customers_contract_id_customer_id_key" ON "contract_customers"("contract_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "contract_counters_company_id_year_key" ON "contract_counters"("company_id", "year");

-- AddForeignKey
ALTER TABLE "company_sales_contacts" ADD CONSTRAINT "company_sales_contacts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_sales_contacts" ADD CONSTRAINT "company_sales_contacts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_bank_accounts" ADD CONSTRAINT "company_bank_accounts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "apartments" ADD CONSTRAINT "apartments_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "apartment_notes" ADD CONSTRAINT "apartment_notes_apartment_id_fkey" FOREIGN KEY ("apartment_id") REFERENCES "apartments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "apartment_notes" ADD CONSTRAINT "apartment_notes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents" ADD CONSTRAINT "agents_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_notes" ADD CONSTRAINT "agent_notes_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_notes" ADD CONSTRAINT "agent_notes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_bank_accounts" ADD CONSTRAINT "agent_bank_accounts_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_office_addresses" ADD CONSTRAINT "agent_office_addresses_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_apartment_id_fkey" FOREIGN KEY ("apartment_id") REFERENCES "apartments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_sales_rep_id_fkey" FOREIGN KEY ("sales_rep_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_sales_manager_id_fkey" FOREIGN KEY ("sales_manager_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_company_authority_id_fkey" FOREIGN KEY ("company_authority_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_expense_items" ADD CONSTRAINT "sale_expense_items_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_expense_items" ADD CONSTRAINT "sale_expense_items_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "installments" ADD CONSTRAINT "installments_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "installments" ADD CONSTRAINT "installments_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collections" ADD CONSTRAINT "collections_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collections" ADD CONSTRAINT "collections_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extra_works_collections" ADD CONSTRAINT "extra_works_collections_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_payments" ADD CONSTRAINT "commission_payments_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_payments" ADD CONSTRAINT "commission_payments_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_payments" ADD CONSTRAINT "commission_payments_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_authorizations" ADD CONSTRAINT "whatsapp_authorizations_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_item_types" ADD CONSTRAINT "expense_item_types_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "apartment_type_options" ADD CONSTRAINT "apartment_type_options_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facade_options" ADD CONSTRAINT "facade_options_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "currency_options" ADD CONSTRAINT "currency_options_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "apartment_feature_options" ADD CONSTRAINT "apartment_feature_options_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "site_feature_options" ADD CONSTRAINT "site_feature_options_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_feature_options" ADD CONSTRAINT "store_feature_options_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_templates" ADD CONSTRAINT "contract_templates_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generated_contracts" ADD CONSTRAINT "generated_contracts_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generated_contracts" ADD CONSTRAINT "generated_contracts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generated_contracts" ADD CONSTRAINT "generated_contracts_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generated_contracts" ADD CONSTRAINT "generated_contracts_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "contract_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generated_contract_sales" ADD CONSTRAINT "generated_contract_sales_generated_contract_id_fkey" FOREIGN KEY ("generated_contract_id") REFERENCES "generated_contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generated_contract_sales" ADD CONSTRAINT "generated_contract_sales_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_customers" ADD CONSTRAINT "contract_customers_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_customers" ADD CONSTRAINT "contract_customers_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_counters" ADD CONSTRAINT "contract_counters_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

