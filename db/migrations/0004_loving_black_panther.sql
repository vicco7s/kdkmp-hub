CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "koperasis" ALTER COLUMN "enabled_modules" SET DEFAULT '{"dokumen":true,"subsidi_warga":false,"bank_jelantah":false,"ai_scan":false,"ai_assistant":false}'::jsonb;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "requested_koperasi_name" text DEFAULT '' NOT NULL;