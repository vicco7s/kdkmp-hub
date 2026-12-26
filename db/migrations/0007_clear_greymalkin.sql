CREATE TABLE "sales_reports" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"koperasi_id" uuid NOT NULL,
	"report_date" date NOT NULL,
	"tunai" integer DEFAULT 0 NOT NULL,
	"non_tunai" integer DEFAULT 0 NOT NULL,
	"transfer" integer DEFAULT 0 NOT NULL,
	"total_omzet" integer DEFAULT 0 NOT NULL,
	"selisih" integer DEFAULT 0 NOT NULL,
	"keterangan" text DEFAULT 'Belum Di TF' NOT NULL,
	"bukti_setoran_url" text,
	"bukti_struk_url" text,
	"bukti_edc_url" text,
	"catatan" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_reports_tunai_check" CHECK ("sales_reports"."tunai" >= 0),
	CONSTRAINT "sales_reports_non_tunai_check" CHECK ("sales_reports"."non_tunai" >= 0),
	CONSTRAINT "sales_reports_transfer_check" CHECK ("sales_reports"."transfer" >= 0),
	CONSTRAINT "sales_reports_total_omzet_check" CHECK ("sales_reports"."total_omzet" >= 0),
	CONSTRAINT "sales_reports_keterangan_check" CHECK ("sales_reports"."keterangan" IN ('Belum Di TF', 'Transfer', 'EDC/Qris'))
);
--> statement-breakpoint
ALTER TABLE "koperasis" ALTER COLUMN "enabled_modules" SET DEFAULT '{"dokumen":true,"subsidi_warga":false,"bank_jelantah":false,"ai_scan":false,"ai_assistant":false,"sales_report":false}'::jsonb;--> statement-breakpoint
ALTER TABLE "koperasis" ADD COLUMN "sales_drive_webhook_url" text;--> statement-breakpoint
ALTER TABLE "koperasis" ADD COLUMN "sales_drive_webhook_secret" text;--> statement-breakpoint
ALTER TABLE "sales_reports" ADD CONSTRAINT "sales_reports_koperasi_id_koperasis_id_fk" FOREIGN KEY ("koperasi_id") REFERENCES "public"."koperasis"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_reports" ADD CONSTRAINT "sales_reports_created_by_user_profiles_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profiles"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sales_reports_koperasi_date_uidx" ON "sales_reports" USING btree ("koperasi_id","report_date");--> statement-breakpoint
CREATE INDEX "sales_reports_koperasi_date_desc_idx" ON "sales_reports" USING btree ("koperasi_id","report_date" DESC NULLS LAST,"updated_at" DESC NULLS LAST);