import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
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
    salesDriveWebhookUrl: text("sales_drive_webhook_url"),
    salesDriveWebhookSecret: text("sales_drive_webhook_secret"),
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
    requestedKoperasiName: text("requested_koperasi_name").notNull().default(""),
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

export type BatchStatus = "OPEN" | "CLOSED";
export type QuotaMode = "per_kk" | "per_ktp";
export type QuotaPeriod = "rolling_7d" | "per_batch";
export type BeneficiaryCategory = "RUMAH_TANGGA" | "UMKM";
export type MapSyncStatus = "NOT_REQUIRED" | "PENDING" | "SYNCED";

export const commodities = pgTable(
  "commodities",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    koperasiId: uuid("koperasi_id")
      .notNull()
      .references(() => koperasis.id, { onDelete: "restrict" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    unit: text("unit").notNull(),
    defaultPrice: integer("default_price").notNull().default(0),
    rtMaxQuota: integer("rt_max_quota").notNull().default(1),
    umkmMaxQuota: integer("umkm_max_quota").notNull().default(3),
    rtMonthlyQuota: integer("rt_monthly_quota"),
    umkmMonthlyQuota: integer("umkm_monthly_quota"),
    quotaPeriod: text("quota_period")
      .$type<QuotaPeriod>()
      .notNull()
      .default("rolling_7d"),
    requireOfficialKk: boolean("require_official_kk").notNull().default(false),
    enableMapCompanion: boolean("enable_map_companion")
      .notNull()
      .default(false),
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
      "commodities_code_check",
      sql`${table.code} ~ '^[A-Z0-9_]{2,40}$'`,
    ),
    check("commodities_default_price_check", sql`${table.defaultPrice} >= 0`),
    check("commodities_rt_max_quota_check", sql`${table.rtMaxQuota} > 0`),
    check("commodities_umkm_max_quota_check", sql`${table.umkmMaxQuota} > 0`),
    check(
      "commodities_rt_monthly_quota_check",
      sql`${table.rtMonthlyQuota} IS NULL OR ${table.rtMonthlyQuota} > 0`,
    ),
    check(
      "commodities_umkm_monthly_quota_check",
      sql`${table.umkmMonthlyQuota} IS NULL OR ${table.umkmMonthlyQuota} > 0`,
    ),
    check(
      "commodities_quota_period_check",
      sql`${table.quotaPeriod} IN ('rolling_7d', 'per_batch')`,
    ),
    uniqueIndex("commodities_koperasi_code_uidx").on(
      table.koperasiId,
      table.code,
    ),
    index("commodities_koperasi_active_name_idx").on(
      table.koperasiId,
      table.isActive,
      table.name,
    ),
  ],
);

export const stockBatches = pgTable(
  "stock_batches",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    koperasiId: uuid("koperasi_id")
      .notNull()
      .references(() => koperasis.id, { onDelete: "restrict" }),
    commodityId: uuid("commodity_id")
      .notNull()
      .references(() => commodities.id, { onDelete: "restrict" }),
    batchName: text("batch_name").notNull(),
    initialStock: integer("initial_stock").notNull(),
    remainingStock: integer("remaining_stock").notNull(),
    price: integer("price").notNull().default(0),
    status: text("status").$type<BatchStatus>().notNull().default("OPEN"),
    quotaMode: text("quota_mode")
      .$type<QuotaMode>()
      .notNull()
      .default("per_kk"),
    openedByUserId: uuid("opened_by_user_id").references(
      () => userProfiles.userId,
      { onDelete: "set null" },
    ),
    openedByEmail: text("opened_by_email"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "stock_batches_status_check",
      sql`${table.status} IN ('OPEN', 'CLOSED')`,
    ),
    check(
      "stock_batches_quota_mode_check",
      sql`${table.quotaMode} IN ('per_kk', 'per_ktp')`,
    ),
    check("stock_batches_initial_stock_check", sql`${table.initialStock} > 0`),
    check(
      "stock_batches_remaining_stock_check",
      sql`${table.remainingStock} >= 0 AND ${table.remainingStock} <= ${table.initialStock}`,
    ),
    check("stock_batches_price_check", sql`${table.price} >= 0`),
    uniqueIndex("stock_batches_koperasi_commodity_open_uidx")
      .on(table.koperasiId, table.commodityId)
      .where(sql`${table.status} = 'OPEN'`),
    index("stock_batches_koperasi_status_created_idx").on(
      table.koperasiId,
      table.status,
      table.createdAt.desc(),
    ),
    index("stock_batches_commodity_idx").on(table.commodityId),
  ],
);

export const beneficiaries = pgTable(
  "beneficiaries",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    koperasiId: uuid("koperasi_id")
      .notNull()
      .references(() => koperasis.id, { onDelete: "restrict" }),
    nik: text("nik").notNull(),
    noKk: text("no_kk").notNull(),
    fullName: text("full_name").notNull(),
    rtRw: text("rt_rw").notNull(),
    address: text("address").notNull().default(""),
    nib: text("nib").notNull().default(""),
    isRegisteredMap: boolean("is_registered_map").notNull().default(false),
    category: text("category")
      .$type<BeneficiaryCategory>()
      .notNull()
      .default("RUMAH_TANGGA"),
    weeklyQuota: integer("weekly_quota").notNull().default(1),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check("beneficiaries_nik_check", sql`${table.nik} ~ '^[0-9]{16}$'`),
    check("beneficiaries_no_kk_check", sql`${table.noKk} ~ '^[0-9]{16}$'`),
    check(
      "beneficiaries_category_check",
      sql`${table.category} IN ('RUMAH_TANGGA', 'UMKM')`,
    ),
    check("beneficiaries_weekly_quota_check", sql`${table.weeklyQuota} > 0`),
    uniqueIndex("beneficiaries_koperasi_nik_uidx").on(
      table.koperasiId,
      table.nik,
    ),
    index("beneficiaries_koperasi_no_kk_idx").on(table.koperasiId, table.noKk),
    index("beneficiaries_koperasi_active_name_idx").on(
      table.koperasiId,
      table.isActive,
      table.fullName,
    ),
  ],
);

export const subsidyTransactions = pgTable(
  "subsidy_transactions",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    koperasiId: uuid("koperasi_id")
      .notNull()
      .references(() => koperasis.id, { onDelete: "restrict" }),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => stockBatches.id, { onDelete: "restrict" }),
    beneficiaryId: uuid("beneficiary_id")
      .notNull()
      .references(() => beneficiaries.id, { onDelete: "restrict" }),
    quantity: integer("quantity").notNull(),
    unitPrice: integer("unit_price").notNull(),
    totalPrice: integer("total_price").notNull(),
    operatorUserId: uuid("operator_user_id").references(
      () => userProfiles.userId,
      { onDelete: "set null" },
    ),
    operatorEmail: text("operator_email"),
    mapSyncStatus: text("map_sync_status")
      .$type<MapSyncStatus>()
      .notNull()
      .default("NOT_REQUIRED"),
    mapSyncedAt: timestamp("map_synced_at", { withTimezone: true }),
    mapSyncedByEmail: text("map_synced_by_email"),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedByEmail: text("voided_by_email"),
    voidReason: text("void_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check("subsidy_transactions_quantity_check", sql`${table.quantity} > 0`),
    check(
      "subsidy_transactions_unit_price_check",
      sql`${table.unitPrice} >= 0`,
    ),
    check(
      "subsidy_transactions_total_price_check",
      sql`${table.totalPrice} >= 0`,
    ),
    check(
      "subsidy_transactions_map_sync_status_check",
      sql`${table.mapSyncStatus} IN ('NOT_REQUIRED', 'PENDING', 'SYNCED')`,
    ),
    index("subsidy_transactions_koperasi_active_created_idx")
      .on(table.koperasiId, table.createdAt.desc())
      .where(sql`${table.voidedAt} IS NULL`),
    index("subsidy_transactions_koperasi_batch_ben_idx")
      .on(table.koperasiId, table.batchId, table.beneficiaryId)
      .where(sql`${table.voidedAt} IS NULL`),
    index("subsidy_transactions_koperasi_ben_idx")
      .on(table.koperasiId, table.beneficiaryId)
      .where(sql`${table.voidedAt} IS NULL`),
    index("subsidy_transactions_koperasi_map_pending_idx")
      .on(table.koperasiId, table.createdAt.desc())
      .where(
        sql`${table.mapSyncStatus} = 'PENDING' AND ${table.voidedAt} IS NULL`,
      ),
  ],
);

export type CommodityRow = typeof commodities.$inferSelect;
export type StockBatchRow = typeof stockBatches.$inferSelect;
export type BeneficiaryRow = typeof beneficiaries.$inferSelect;
export type SubsidyTransactionRow = typeof subsidyTransactions.$inferSelect;

export type JelantahEntryType = "DEPOSIT" | "REDEEM";

export const jelantahSettings = pgTable(
  "jelantah_settings",
  {
    koperasiId: uuid("koperasi_id")
      .primaryKey()
      .references(() => koperasis.id, { onDelete: "restrict" }),
    pointsPerLiter: integer("points_per_liter").notNull().default(2500),
    minRedeemPoints: integer("min_redeem_points").notNull().default(20000),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedByEmail: text("updated_by_email"),
  },
  (table) => [
    check(
      "jelantah_settings_points_per_liter_check",
      sql`${table.pointsPerLiter} > 0`,
    ),
    check(
      "jelantah_settings_min_redeem_points_check",
      sql`${table.minRedeemPoints} >= 0`,
    ),
  ],
);

export const jelantahRewardItems = pgTable(
  "jelantah_reward_items",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    koperasiId: uuid("koperasi_id")
      .notNull()
      .references(() => koperasis.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    unit: text("unit").notNull(),
    pointsCost: integer("points_cost").notNull(),
    stock: integer("stock").notNull().default(0),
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
      "jelantah_reward_items_points_cost_check",
      sql`${table.pointsCost} > 0`,
    ),
    check("jelantah_reward_items_stock_check", sql`${table.stock} >= 0`),
    index("jelantah_reward_items_koperasi_active_name_idx").on(
      table.koperasiId,
      table.isActive,
      table.name,
    ),
  ],
);

export const jelantahLedger = pgTable(
  "jelantah_ledger",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    koperasiId: uuid("koperasi_id")
      .notNull()
      .references(() => koperasis.id, { onDelete: "restrict" }),
    beneficiaryId: uuid("beneficiary_id")
      .notNull()
      .references(() => beneficiaries.id, { onDelete: "restrict" }),
    entryType: text("entry_type").$type<JelantahEntryType>().notNull(),
    liters: numeric("liters", { precision: 10, scale: 2 }),
    rateSnapshot: integer("rate_snapshot"),
    rewardItemId: uuid("reward_item_id").references(
      () => jelantahRewardItems.id,
      { onDelete: "restrict" },
    ),
    rewardQty: integer("reward_qty"),
    points: integer("points").notNull(),
    operatorUserId: uuid("operator_user_id").references(
      () => userProfiles.userId,
      { onDelete: "set null" },
    ),
    operatorEmail: text("operator_email"),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedByEmail: text("voided_by_email"),
    voidReason: text("void_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "jelantah_ledger_entry_type_check",
      sql`${table.entryType} IN ('DEPOSIT', 'REDEEM')`,
    ),
    check("jelantah_ledger_points_nonzero_check", sql`${table.points} <> 0`),
    check(
      "jelantah_ledger_payload_check",
      sql`(${table.entryType} = 'DEPOSIT' AND ${table.points} > 0 AND ${table.liters} > 0 AND ${table.rateSnapshot} > 0) OR (${table.entryType} = 'REDEEM' AND ${table.points} < 0 AND ${table.rewardItemId} IS NOT NULL AND ${table.rewardQty} > 0)`,
    ),
    index("jelantah_ledger_koperasi_ben_active_idx")
      .on(table.koperasiId, table.beneficiaryId)
      .where(sql`${table.voidedAt} IS NULL`),
    index("jelantah_ledger_koperasi_created_idx").on(
      table.koperasiId,
      table.createdAt.desc(),
    ),
  ],
);

export const jelantahCollectorSales = pgTable(
  "jelantah_collector_sales",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    koperasiId: uuid("koperasi_id")
      .notNull()
      .references(() => koperasis.id, { onDelete: "restrict" }),
    liters: numeric("liters", { precision: 10, scale: 2 }).notNull(),
    pricePerLiter: integer("price_per_liter").notNull(),
    totalAmount: integer("total_amount").notNull(),
    buyerName: text("buyer_name"),
    note: text("note"),
    operatorUserId: uuid("operator_user_id").references(
      () => userProfiles.userId,
      { onDelete: "set null" },
    ),
    operatorEmail: text("operator_email"),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedByEmail: text("voided_by_email"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check("jelantah_collector_sales_liters_check", sql`${table.liters} > 0`),
    check(
      "jelantah_collector_sales_price_check",
      sql`${table.pricePerLiter} >= 0`,
    ),
    check(
      "jelantah_collector_sales_total_check",
      sql`${table.totalAmount} >= 0`,
    ),
    index("jelantah_collector_sales_koperasi_created_idx").on(
      table.koperasiId,
      table.createdAt.desc(),
    ),
  ],
);

export type JelantahSettingsRow = typeof jelantahSettings.$inferSelect;
export type JelantahRewardItemRow = typeof jelantahRewardItems.$inferSelect;
export type JelantahLedgerRow = typeof jelantahLedger.$inferSelect;
export type JelantahCollectorSaleRow = typeof jelantahCollectorSales.$inferSelect;

export const securityRateLimits = pgTable(
  "security_rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull().default(1),
    resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("security_rate_limits_reset_at_idx").on(table.resetAt)],
);

export type SecurityRateLimitRow = typeof securityRateLimits.$inferSelect;

export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type AppSettingRow = typeof appSettings.$inferSelect;

export type SalesKeterangan = "Belum Di TF" | "Transfer" | "EDC/Qris";

export const salesReports = pgTable(
  "sales_reports",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    koperasiId: uuid("koperasi_id")
      .notNull()
      .references(() => koperasis.id, { onDelete: "restrict" }),
    reportDate: date("report_date", { mode: "string" }).notNull(),
    tunai: integer("tunai").notNull().default(0),
    nonTunai: integer("non_tunai").notNull().default(0),
    transfer: integer("transfer").notNull().default(0),
    totalOmzet: integer("total_omzet").notNull().default(0),
    selisih: integer("selisih").notNull().default(0),
    keterangan: text("keterangan")
      .$type<SalesKeterangan>()
      .notNull()
      .default("Belum Di TF"),
    buktiSetoranUrl: text("bukti_setoran_url"),
    buktiStrukUrl: text("bukti_struk_url"),
    buktiEdcUrl: text("bukti_edc_url"),
    catatan: text("catatan"),
    createdBy: uuid("created_by").references(() => userProfiles.userId, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("sales_reports_koperasi_date_uidx").on(
      table.koperasiId,
      table.reportDate,
    ),
    index("sales_reports_koperasi_date_desc_idx").on(
      table.koperasiId,
      table.reportDate.desc(),
      table.updatedAt.desc(),
    ),
    check("sales_reports_tunai_check", sql`${table.tunai} >= 0`),
    check("sales_reports_non_tunai_check", sql`${table.nonTunai} >= 0`),
    check("sales_reports_transfer_check", sql`${table.transfer} >= 0`),
    check("sales_reports_total_omzet_check", sql`${table.totalOmzet} >= 0`),
    check(
      "sales_reports_keterangan_check",
      sql`${table.keterangan} IN ('Belum Di TF', 'Transfer', 'EDC/Qris')`,
    ),
  ],
);

export type SalesReportRow = typeof salesReports.$inferSelect;
