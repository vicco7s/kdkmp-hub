CREATE TABLE "ai_credit_ledger" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"koperasi_id" uuid NOT NULL,
	"delta" integer NOT NULL,
	"balance_after" integer NOT NULL,
	"entry_type" text NOT NULL,
	"note" text NOT NULL,
	"actor_user_id" uuid,
	"actor_email" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_credit_ledger_delta_check" CHECK ("ai_credit_ledger"."delta" <> 0),
	CONSTRAINT "ai_credit_ledger_balance_after_check" CHECK ("ai_credit_ledger"."balance_after" >= 0),
	CONSTRAINT "ai_credit_ledger_entry_type_check" CHECK ("ai_credit_ledger"."entry_type" IN ('TOPUP', 'ADJUSTMENT', 'SCAN_USAGE', 'REFUND'))
);
--> statement-breakpoint
CREATE TABLE "koperasi_invites" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"koperasi_id" uuid NOT NULL,
	"email" text NOT NULL,
	"full_name" text DEFAULT '' NOT NULL,
	"role" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"invited_by_user_id" uuid NOT NULL,
	"claimed_by_user_id" uuid,
	"claimed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "koperasi_invites_role_check" CHECK ("koperasi_invites"."role" IN ('ADMIN', 'PEGAWAI')),
	CONSTRAINT "koperasi_invites_status_check" CHECK ("koperasi_invites"."status" IN ('PENDING', 'CLAIMED', 'REVOKED'))
);
--> statement-breakpoint
CREATE TABLE "koperasi_memberships" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"koperasi_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"assigned_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "koperasi_memberships_role_check" CHECK ("koperasi_memberships"."role" IN ('ADMIN', 'PEGAWAI')),
	CONSTRAINT "koperasi_memberships_status_check" CHECK ("koperasi_memberships"."status" IN ('ACTIVE', 'DISABLED'))
);
--> statement-breakpoint
CREATE TABLE "koperasis" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"logo_url" text,
	"timezone" text DEFAULT 'Asia/Makassar' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"enabled_modules" jsonb DEFAULT '{"dokumen":true,"subsidi_warga":false,"bank_jelantah":false,"ai_scan":false}'::jsonb NOT NULL,
	"ai_scan_credits" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "koperasis_slug_unique" UNIQUE("slug"),
	CONSTRAINT "koperasis_slug_check" CHECK ("koperasis"."slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND length("koperasis"."slug") BETWEEN 2 AND 60),
	CONSTRAINT "koperasis_timezone_check" CHECK ("koperasis"."timezone" IN ('Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura')),
	CONSTRAINT "koperasis_ai_scan_credits_check" CHECK ("koperasis"."ai_scan_credits" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stb_documents" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"koperasi_id" uuid NOT NULL,
	"stb_number" text NOT NULL,
	"no_do" text DEFAULT '' NOT NULL,
	"no_po" text DEFAULT '' NOT NULL,
	"received_date" date NOT NULL,
	"received_time" text DEFAULT '' NOT NULL,
	"sender_name" text NOT NULL,
	"sender_address" text DEFAULT '' NOT NULL,
	"receiver_name" text NOT NULL,
	"items" jsonb NOT NULL,
	"created_by_name" text DEFAULT '' NOT NULL,
	"received_by_name" text DEFAULT '' NOT NULL,
	"operator_user_id" uuid,
	"operator_email" text,
	"updated_by_email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"voided_at" timestamp with time zone,
	"voided_by_email" text,
	"void_reason" text,
	CONSTRAINT "stb_documents_items_check" CHECK (jsonb_typeof("stb_documents"."items") = 'array' AND jsonb_array_length("stb_documents"."items") >= 1)
);
--> statement-breakpoint
CREATE TABLE "stb_sequences" (
	"koperasi_id" uuid NOT NULL,
	"date_key" text NOT NULL,
	"last_seq" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "stb_sequences_koperasi_id_date_key_pk" PRIMARY KEY("koperasi_id","date_key"),
	CONSTRAINT "stb_sequences_last_seq_check" CHECK ("stb_sequences"."last_seq" >= 0)
);
--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"full_name" text DEFAULT '' NOT NULL,
	"global_role" text DEFAULT 'USER' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_profiles_email_unique" UNIQUE("email"),
	CONSTRAINT "user_profiles_global_role_check" CHECK ("user_profiles"."global_role" IN ('SUPERADMIN', 'USER'))
);
--> statement-breakpoint
ALTER TABLE "ai_credit_ledger" ADD CONSTRAINT "ai_credit_ledger_koperasi_id_koperasis_id_fk" FOREIGN KEY ("koperasi_id") REFERENCES "public"."koperasis"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_credit_ledger" ADD CONSTRAINT "ai_credit_ledger_actor_user_id_user_profiles_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user_profiles"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "koperasi_invites" ADD CONSTRAINT "koperasi_invites_koperasi_id_koperasis_id_fk" FOREIGN KEY ("koperasi_id") REFERENCES "public"."koperasis"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "koperasi_invites" ADD CONSTRAINT "koperasi_invites_invited_by_user_id_user_profiles_user_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."user_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "koperasi_invites" ADD CONSTRAINT "koperasi_invites_claimed_by_user_id_user_profiles_user_id_fk" FOREIGN KEY ("claimed_by_user_id") REFERENCES "public"."user_profiles"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "koperasi_memberships" ADD CONSTRAINT "koperasi_memberships_koperasi_id_koperasis_id_fk" FOREIGN KEY ("koperasi_id") REFERENCES "public"."koperasis"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "koperasi_memberships" ADD CONSTRAINT "koperasi_memberships_user_id_user_profiles_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "koperasi_memberships" ADD CONSTRAINT "koperasi_memberships_assigned_by_user_id_user_profiles_user_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."user_profiles"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stb_documents" ADD CONSTRAINT "stb_documents_koperasi_id_koperasis_id_fk" FOREIGN KEY ("koperasi_id") REFERENCES "public"."koperasis"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stb_documents" ADD CONSTRAINT "stb_documents_operator_user_id_user_profiles_user_id_fk" FOREIGN KEY ("operator_user_id") REFERENCES "public"."user_profiles"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stb_sequences" ADD CONSTRAINT "stb_sequences_koperasi_id_koperasis_id_fk" FOREIGN KEY ("koperasi_id") REFERENCES "public"."koperasis"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_credit_ledger_koperasi_created_idx" ON "ai_credit_ledger" USING btree ("koperasi_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "koperasi_invites_pending_email_uidx" ON "koperasi_invites" USING btree ("email") WHERE "koperasi_invites"."status" = 'PENDING';--> statement-breakpoint
CREATE INDEX "koperasi_invites_koperasi_status_created_idx" ON "koperasi_invites" USING btree ("koperasi_id","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "koperasi_memberships_koperasi_user_uidx" ON "koperasi_memberships" USING btree ("koperasi_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "koperasi_memberships_active_user_uidx" ON "koperasi_memberships" USING btree ("user_id") WHERE "koperasi_memberships"."status" = 'ACTIVE';--> statement-breakpoint
CREATE INDEX "koperasi_memberships_koperasi_status_role_idx" ON "koperasi_memberships" USING btree ("koperasi_id","status","role");--> statement-breakpoint
CREATE UNIQUE INDEX "stb_documents_koperasi_stb_number_uidx" ON "stb_documents" USING btree ("koperasi_id","stb_number");--> statement-breakpoint
CREATE INDEX "stb_documents_koperasi_received_created_idx" ON "stb_documents" USING btree ("koperasi_id","received_date" DESC NULLS LAST,"created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "stb_documents_koperasi_active_created_idx" ON "stb_documents" USING btree ("koperasi_id","created_at" DESC NULLS LAST) WHERE "stb_documents"."voided_at" IS NULL;