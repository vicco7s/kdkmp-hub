ALTER TABLE "beneficiaries" ADD COLUMN "address" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "beneficiaries" ADD COLUMN "nib" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "beneficiaries" ADD COLUMN "is_registered_map" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "commodities" ADD COLUMN "rt_monthly_quota" integer;--> statement-breakpoint
ALTER TABLE "commodities" ADD COLUMN "umkm_monthly_quota" integer;--> statement-breakpoint
ALTER TABLE "commodities" ADD COLUMN "require_official_kk" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "commodities" ADD COLUMN "enable_map_companion" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "subsidy_transactions" ADD COLUMN "map_sync_status" text DEFAULT 'NOT_REQUIRED' NOT NULL;--> statement-breakpoint
ALTER TABLE "subsidy_transactions" ADD COLUMN "map_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subsidy_transactions" ADD COLUMN "map_synced_by_email" text;--> statement-breakpoint
CREATE INDEX "subsidy_transactions_koperasi_map_pending_idx" ON "subsidy_transactions" USING btree ("koperasi_id","created_at" DESC NULLS LAST) WHERE "subsidy_transactions"."map_sync_status" = 'PENDING' AND "subsidy_transactions"."voided_at" IS NULL;--> statement-breakpoint
ALTER TABLE "commodities" ADD CONSTRAINT "commodities_rt_monthly_quota_check" CHECK ("commodities"."rt_monthly_quota" IS NULL OR "commodities"."rt_monthly_quota" > 0);--> statement-breakpoint
ALTER TABLE "commodities" ADD CONSTRAINT "commodities_umkm_monthly_quota_check" CHECK ("commodities"."umkm_monthly_quota" IS NULL OR "commodities"."umkm_monthly_quota" > 0);--> statement-breakpoint
ALTER TABLE "subsidy_transactions" ADD CONSTRAINT "subsidy_transactions_map_sync_status_check" CHECK ("subsidy_transactions"."map_sync_status" IN ('NOT_REQUIRED', 'PENDING', 'SYNCED'));--> statement-breakpoint
UPDATE "commodities"
SET "rt_monthly_quota" = 4,
    "umkm_monthly_quota" = 16,
    "require_official_kk" = true,
    "enable_map_companion" = true
WHERE "code" = 'LPG_3KG';
