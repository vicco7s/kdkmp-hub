CREATE TABLE "jelantah_collector_sales" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"koperasi_id" uuid NOT NULL,
	"liters" numeric(10, 2) NOT NULL,
	"price_per_liter" integer NOT NULL,
	"total_amount" integer NOT NULL,
	"buyer_name" text,
	"note" text,
	"operator_user_id" uuid,
	"operator_email" text,
	"voided_at" timestamp with time zone,
	"voided_by_email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jelantah_collector_sales_liters_check" CHECK ("jelantah_collector_sales"."liters" > 0),
	CONSTRAINT "jelantah_collector_sales_price_check" CHECK ("jelantah_collector_sales"."price_per_liter" >= 0),
	CONSTRAINT "jelantah_collector_sales_total_check" CHECK ("jelantah_collector_sales"."total_amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "jelantah_ledger" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"koperasi_id" uuid NOT NULL,
	"beneficiary_id" uuid NOT NULL,
	"entry_type" text NOT NULL,
	"liters" numeric(10, 2),
	"rate_snapshot" integer,
	"reward_item_id" uuid,
	"reward_qty" integer,
	"points" integer NOT NULL,
	"operator_user_id" uuid,
	"operator_email" text,
	"voided_at" timestamp with time zone,
	"voided_by_email" text,
	"void_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jelantah_ledger_entry_type_check" CHECK ("jelantah_ledger"."entry_type" IN ('DEPOSIT', 'REDEEM')),
	CONSTRAINT "jelantah_ledger_points_nonzero_check" CHECK ("jelantah_ledger"."points" <> 0),
	CONSTRAINT "jelantah_ledger_payload_check" CHECK (("jelantah_ledger"."entry_type" = 'DEPOSIT' AND "jelantah_ledger"."points" > 0 AND "jelantah_ledger"."liters" > 0 AND "jelantah_ledger"."rate_snapshot" > 0) OR ("jelantah_ledger"."entry_type" = 'REDEEM' AND "jelantah_ledger"."points" < 0 AND "jelantah_ledger"."reward_item_id" IS NOT NULL AND "jelantah_ledger"."reward_qty" > 0))
);
--> statement-breakpoint
CREATE TABLE "jelantah_reward_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"koperasi_id" uuid NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"points_cost" integer NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jelantah_reward_items_points_cost_check" CHECK ("jelantah_reward_items"."points_cost" > 0),
	CONSTRAINT "jelantah_reward_items_stock_check" CHECK ("jelantah_reward_items"."stock" >= 0)
);
--> statement-breakpoint
CREATE TABLE "jelantah_settings" (
	"koperasi_id" uuid PRIMARY KEY NOT NULL,
	"points_per_liter" integer DEFAULT 2500 NOT NULL,
	"min_redeem_points" integer DEFAULT 20000 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_email" text,
	CONSTRAINT "jelantah_settings_points_per_liter_check" CHECK ("jelantah_settings"."points_per_liter" > 0),
	CONSTRAINT "jelantah_settings_min_redeem_points_check" CHECK ("jelantah_settings"."min_redeem_points" >= 0)
);
--> statement-breakpoint
ALTER TABLE "jelantah_collector_sales" ADD CONSTRAINT "jelantah_collector_sales_koperasi_id_koperasis_id_fk" FOREIGN KEY ("koperasi_id") REFERENCES "public"."koperasis"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jelantah_collector_sales" ADD CONSTRAINT "jelantah_collector_sales_operator_user_id_user_profiles_user_id_fk" FOREIGN KEY ("operator_user_id") REFERENCES "public"."user_profiles"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jelantah_ledger" ADD CONSTRAINT "jelantah_ledger_koperasi_id_koperasis_id_fk" FOREIGN KEY ("koperasi_id") REFERENCES "public"."koperasis"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jelantah_ledger" ADD CONSTRAINT "jelantah_ledger_beneficiary_id_beneficiaries_id_fk" FOREIGN KEY ("beneficiary_id") REFERENCES "public"."beneficiaries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jelantah_ledger" ADD CONSTRAINT "jelantah_ledger_reward_item_id_jelantah_reward_items_id_fk" FOREIGN KEY ("reward_item_id") REFERENCES "public"."jelantah_reward_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jelantah_ledger" ADD CONSTRAINT "jelantah_ledger_operator_user_id_user_profiles_user_id_fk" FOREIGN KEY ("operator_user_id") REFERENCES "public"."user_profiles"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jelantah_reward_items" ADD CONSTRAINT "jelantah_reward_items_koperasi_id_koperasis_id_fk" FOREIGN KEY ("koperasi_id") REFERENCES "public"."koperasis"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jelantah_settings" ADD CONSTRAINT "jelantah_settings_koperasi_id_koperasis_id_fk" FOREIGN KEY ("koperasi_id") REFERENCES "public"."koperasis"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jelantah_collector_sales_koperasi_created_idx" ON "jelantah_collector_sales" USING btree ("koperasi_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "jelantah_ledger_koperasi_ben_active_idx" ON "jelantah_ledger" USING btree ("koperasi_id","beneficiary_id") WHERE "jelantah_ledger"."voided_at" IS NULL;--> statement-breakpoint
CREATE INDEX "jelantah_ledger_koperasi_created_idx" ON "jelantah_ledger" USING btree ("koperasi_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "jelantah_reward_items_koperasi_active_name_idx" ON "jelantah_reward_items" USING btree ("koperasi_id","is_active","name");