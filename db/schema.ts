import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  DEFAULT_ENABLED_MODULES,
  type CreditEntryType,
  type EnabledModules,
  type GlobalRole,
  type InviteStatus,
  type KoperasiRole,
  type KoperasiTimezone,
  type MembershipStatus,
} from "../lib/auth/modules.ts";

export type StbItemJson = {
  itemName: string;
  specification: string;
  quantity: number;
  unit: string;
  condition: string;
  notes: string;
};

export const koperasis = pgTable(
  "koperasis",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    address: text("address").notNull().default(""),
    logoUrl: text("logo_url"),
    timezone: text("timezone")
      .$type<KoperasiTimezone>()
      .notNull()
      .default("Asia/Makassar"),
    isActive: boolean("is_active").notNull().default(true),
    enabledModules: jsonb("enabled_modules")
      .$type<EnabledModules>()
      .notNull()
      .default(DEFAULT_ENABLED_MODULES),
    aiScanCredits: integer("ai_scan_credits").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "koperasis_slug_check",
      sql`${table.slug} ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND length(${table.slug}) BETWEEN 2 AND 60`,
    ),
    check(
      "koperasis_timezone_check",
      sql`${table.timezone} IN ('Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura')`,
    ),
    check(
      "koperasis_ai_scan_credits_check",
      sql`${table.aiScanCredits} >= 0`,
    ),
  ],
);

/**
 * 1:1 mirror of neon_auth.user.id with intentionally no cross-schema foreign key.
 */
export const userProfiles = pgTable(
  "user_profiles",
  {
    userId: uuid("user_id").primaryKey(),
    email: text("email").notNull().unique(),
    fullName: text("full_name").notNull().default(""),
    globalRole: text("global_role")
      .$type<GlobalRole>()
      .notNull()
      .default("USER"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "user_profiles_global_role_check",
      sql`${table.globalRole} IN ('SUPERADMIN', 'USER')`,
    ),
  ],
);

export const koperasiMemberships = pgTable(
  "koperasi_memberships",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    koperasiId: uuid("koperasi_id")
      .notNull()
      .references(() => koperasis.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => userProfiles.userId, { onDelete: "cascade" }),
    role: text("role").$type<KoperasiRole>().notNull(),
    status: text("status")
      .$type<MembershipStatus>()
      .notNull()
      .default("ACTIVE"),
    assignedByUserId: uuid("assigned_by_user_id").references(
      () => userProfiles.userId,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "koperasi_memberships_role_check",
      sql`${table.role} IN ('ADMIN', 'PEGAWAI')`,
    ),
    check(
      "koperasi_memberships_status_check",
      sql`${table.status} IN ('ACTIVE', 'DISABLED')`,
    ),
    uniqueIndex("koperasi_memberships_koperasi_user_uidx").on(
      table.koperasiId,
      table.userId,
    ),
    uniqueIndex("koperasi_memberships_active_user_uidx")
      .on(table.userId)
      .where(sql`${table.status} = 'ACTIVE'`),
    index("koperasi_memberships_koperasi_status_role_idx").on(
      table.koperasiId,
      table.status,
      table.role,
    ),
  ],
);

export const koperasiInvites = pgTable(
  "koperasi_invites",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    koperasiId: uuid("koperasi_id")
      .notNull()
      .references(() => koperasis.id, { onDelete: "restrict" }),
    email: text("email").notNull(),
    fullName: text("full_name").notNull().default(""),
    role: text("role").$type<KoperasiRole>().notNull(),
    status: text("status").$type<InviteStatus>().notNull().default("PENDING"),
    invitedByUserId: uuid("invited_by_user_id")
      .notNull()
      .references(() => userProfiles.userId, { onDelete: "restrict" }),
    claimedByUserId: uuid("claimed_by_user_id").references(
      () => userProfiles.userId,
      { onDelete: "set null" },
    ),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "koperasi_invites_role_check",
      sql`${table.role} IN ('ADMIN', 'PEGAWAI')`,
    ),
    check(
      "koperasi_invites_status_check",
      sql`${table.status} IN ('PENDING', 'CLAIMED', 'REVOKED')`,
    ),
    uniqueIndex("koperasi_invites_pending_email_uidx")
      .on(table.email)
      .where(sql`${table.status} = 'PENDING'`),
    index("koperasi_invites_koperasi_status_created_idx").on(
      table.koperasiId,
      table.status,
      table.createdAt.desc(),
    ),
  ],
);

export const aiCreditLedger = pgTable(
  "ai_credit_ledger",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    koperasiId: uuid("koperasi_id")
      .notNull()
      .references(() => koperasis.id, { onDelete: "restrict" }),
    delta: integer("delta").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    entryType: text("entry_type").$type<CreditEntryType>().notNull(),
    note: text("note").notNull(),
    actorUserId: uuid("actor_user_id").references(() => userProfiles.userId, {
      onDelete: "set null",
    }),
    actorEmail: text("actor_email").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check("ai_credit_ledger_delta_check", sql`${table.delta} <> 0`),
    check(
      "ai_credit_ledger_balance_after_check",
      sql`${table.balanceAfter} >= 0`,
    ),
    check(
      "ai_credit_ledger_entry_type_check",
      sql`${table.entryType} IN ('TOPUP', 'ADJUSTMENT', 'SCAN_USAGE', 'REFUND')`,
    ),
    index("ai_credit_ledger_koperasi_created_idx").on(
      table.koperasiId,
      table.createdAt.desc(),
    ),
  ],
);

export const stbSequences = pgTable(
  "stb_sequences",
  {
    koperasiId: uuid("koperasi_id")
      .notNull()
      .references(() => koperasis.id, { onDelete: "restrict" }),
    dateKey: text("date_key").notNull(),
    lastSeq: integer("last_seq").notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.koperasiId, table.dateKey] }),
    check("stb_sequences_last_seq_check", sql`${table.lastSeq} >= 0`),
  ],
);

export const stbDocuments = pgTable(
  "stb_documents",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    koperasiId: uuid("koperasi_id")
      .notNull()
      .references(() => koperasis.id, { onDelete: "restrict" }),
    stbNumber: text("stb_number").notNull(),
    noDo: text("no_do").notNull().default(""),
    noPo: text("no_po").notNull().default(""),
    receivedDate: date("received_date", { mode: "string" }).notNull(),
    receivedTime: text("received_time").notNull().default(""),
    senderName: text("sender_name").notNull(),
    senderAddress: text("sender_address").notNull().default(""),
    receiverName: text("receiver_name").notNull(),
    items: jsonb("items").$type<StbItemJson[]>().notNull(),
    createdByName: text("created_by_name").notNull().default(""),
    receivedByName: text("received_by_name").notNull().default(""),
    operatorUserId: uuid("operator_user_id").references(
      () => userProfiles.userId,
      { onDelete: "set null" },
    ),
    operatorEmail: text("operator_email"),
    updatedByEmail: text("updated_by_email"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedByEmail: text("voided_by_email"),
    voidReason: text("void_reason"),
  },
  (table) => [
    check(
      "stb_documents_items_check",
      sql`jsonb_typeof(${table.items}) = 'array' AND jsonb_array_length(${table.items}) >= 1`,
    ),
    uniqueIndex("stb_documents_koperasi_stb_number_uidx").on(
      table.koperasiId,
      table.stbNumber,
    ),
    index("stb_documents_koperasi_received_created_idx").on(
      table.koperasiId,
      table.receivedDate.desc(),
      table.createdAt.desc(),
    ),
    index("stb_documents_koperasi_active_created_idx")
      .on(table.koperasiId, table.createdAt.desc())
      .where(sql`${table.voidedAt} IS NULL`),
  ],
);

export type KoperasiRow = typeof koperasis.$inferSelect;
export type UserProfileRow = typeof userProfiles.$inferSelect;
export type KoperasiMembershipRow = typeof koperasiMemberships.$inferSelect;
export type KoperasiInviteRow = typeof koperasiInvites.$inferSelect;
export type AiCreditLedgerRow = typeof aiCreditLedger.$inferSelect;
export type StbDocumentRow = typeof stbDocuments.$inferSelect;
