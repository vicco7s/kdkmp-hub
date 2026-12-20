CREATE TABLE "beneficiaries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"koperasi_id" uuid NOT NULL,
	"nik" text NOT NULL,
	"no_kk" text NOT NULL,
	"full_name" text NOT NULL,
	"rt_rw" text NOT NULL,
	"category" text DEFAULT 'RUMAH_TANGGA' NOT NULL,
	"weekly_quota" integer DEFAULT 1 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "beneficiaries_nik_check" CHECK ("beneficiaries"."nik" ~ '^[0-9]{16}$'),
	CONSTRAINT "beneficiaries_no_kk_check" CHECK ("beneficiaries"."no_kk" ~ '^[0-9]{16}$'),
	CONSTRAINT "beneficiaries_category_check" CHECK ("beneficiaries"."category" IN ('RUMAH_TANGGA', 'UMKM')),
	CONSTRAINT "beneficiaries_weekly_quota_check" CHECK ("beneficiaries"."weekly_quota" > 0)
);
--> statement-breakpoint
CREATE TABLE "commodities" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"koperasi_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"default_price" integer DEFAULT 0 NOT NULL,
	"rt_max_quota" integer DEFAULT 1 NOT NULL,
	"umkm_max_quota" integer DEFAULT 3 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commodities_code_check" CHECK ("commodities"."code" ~ '^[A-Z0-9_]{2,40}$'),
	CONSTRAINT "commodities_default_price_check" CHECK ("commodities"."default_price" >= 0),
	CONSTRAINT "commodities_rt_max_quota_check" CHECK ("commodities"."rt_max_quota" > 0),
	CONSTRAINT "commodities_umkm_max_quota_check" CHECK ("commodities"."umkm_max_quota" > 0)
);
--> statement-breakpoint
CREATE TABLE "stock_batches" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"koperasi_id" uuid NOT NULL,
	"commodity_id" uuid NOT NULL,
	"batch_name" text NOT NULL,
	"initial_stock" integer NOT NULL,
	"remaining_stock" integer NOT NULL,
	"price" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"quota_mode" text DEFAULT 'per_kk' NOT NULL,
	"opened_by_user_id" uuid,
	"opened_by_email" text,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_batches_status_check" CHECK ("stock_batches"."status" IN ('OPEN', 'CLOSED')),
	CONSTRAINT "stock_batches_quota_mode_check" CHECK ("stock_batches"."quota_mode" IN ('per_kk', 'per_ktp')),
	CONSTRAINT "stock_batches_initial_stock_check" CHECK ("stock_batches"."initial_stock" > 0),
	CONSTRAINT "stock_batches_remaining_stock_check" CHECK ("stock_batches"."remaining_stock" >= 0 AND "stock_batches"."remaining_stock" <= "stock_batches"."initial_stock"),
	CONSTRAINT "stock_batches_price_check" CHECK ("stock_batches"."price" >= 0)
);
--> statement-breakpoint
CREATE TABLE "subsidy_transactions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"koperasi_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"beneficiary_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price" integer NOT NULL,
	"total_price" integer NOT NULL,
	"operator_user_id" uuid,
	"operator_email" text,
	"voided_at" timestamp with time zone,
	"voided_by_email" text,
	"void_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subsidy_transactions_quantity_check" CHECK ("subsidy_transactions"."quantity" > 0),
	CONSTRAINT "subsidy_transactions_unit_price_check" CHECK ("subsidy_transactions"."unit_price" >= 0),
	CONSTRAINT "subsidy_transactions_total_price_check" CHECK ("subsidy_transactions"."total_price" >= 0)
);
--> statement-breakpoint
ALTER TABLE "beneficiaries" ADD CONSTRAINT "beneficiaries_koperasi_id_koperasis_id_fk" FOREIGN KEY ("koperasi_id") REFERENCES "public"."koperasis"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commodities" ADD CONSTRAINT "commodities_koperasi_id_koperasis_id_fk" FOREIGN KEY ("koperasi_id") REFERENCES "public"."koperasis"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_koperasi_id_koperasis_id_fk" FOREIGN KEY ("koperasi_id") REFERENCES "public"."koperasis"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_commodity_id_commodities_id_fk" FOREIGN KEY ("commodity_id") REFERENCES "public"."commodities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_opened_by_user_id_user_profiles_user_id_fk" FOREIGN KEY ("opened_by_user_id") REFERENCES "public"."user_profiles"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_transactions" ADD CONSTRAINT "subsidy_transactions_koperasi_id_koperasis_id_fk" FOREIGN KEY ("koperasi_id") REFERENCES "public"."koperasis"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_transactions" ADD CONSTRAINT "subsidy_transactions_batch_id_stock_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."stock_batches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_transactions" ADD CONSTRAINT "subsidy_transactions_beneficiary_id_beneficiaries_id_fk" FOREIGN KEY ("beneficiary_id") REFERENCES "public"."beneficiaries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_transactions" ADD CONSTRAINT "subsidy_transactions_operator_user_id_user_profiles_user_id_fk" FOREIGN KEY ("operator_user_id") REFERENCES "public"."user_profiles"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "beneficiaries_koperasi_nik_uidx" ON "beneficiaries" USING btree ("koperasi_id","nik");--> statement-breakpoint
CREATE INDEX "beneficiaries_koperasi_no_kk_idx" ON "beneficiaries" USING btree ("koperasi_id","no_kk");--> statement-breakpoint
CREATE INDEX "beneficiaries_koperasi_active_name_idx" ON "beneficiaries" USING btree ("koperasi_id","is_active","full_name");--> statement-breakpoint
CREATE UNIQUE INDEX "commodities_koperasi_code_uidx" ON "commodities" USING btree ("koperasi_id","code");--> statement-breakpoint
CREATE INDEX "commodities_koperasi_active_name_idx" ON "commodities" USING btree ("koperasi_id","is_active","name");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_batches_koperasi_commodity_open_uidx" ON "stock_batches" USING btree ("koperasi_id","commodity_id") WHERE "stock_batches"."status" = 'OPEN';--> statement-breakpoint
CREATE INDEX "stock_batches_koperasi_status_created_idx" ON "stock_batches" USING btree ("koperasi_id","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "stock_batches_commodity_idx" ON "stock_batches" USING btree ("commodity_id");--> statement-breakpoint
CREATE INDEX "subsidy_transactions_koperasi_active_created_idx" ON "subsidy_transactions" USING btree ("koperasi_id","created_at" DESC NULLS LAST) WHERE "subsidy_transactions"."voided_at" IS NULL;--> statement-breakpoint
CREATE INDEX "subsidy_transactions_koperasi_batch_ben_idx" ON "subsidy_transactions" USING btree ("koperasi_id","batch_id","beneficiary_id") WHERE "subsidy_transactions"."voided_at" IS NULL;--> statement-breakpoint
CREATE INDEX "subsidy_transactions_koperasi_ben_idx" ON "subsidy_transactions" USING btree ("koperasi_id","beneficiary_id") WHERE "subsidy_transactions"."voided_at" IS NULL;