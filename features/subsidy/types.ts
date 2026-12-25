import type {
  BatchStatus,
  BeneficiaryCategory,
  MapSyncStatus,
  QuotaMode,
  QuotaPeriod,
} from "../../db/schema.ts";
import type { KoperasiTimezone } from "../../lib/auth/modules.ts";

export type {
  BatchStatus,
  BeneficiaryCategory,
  KoperasiTimezone,
  MapSyncStatus,
  QuotaMode,
  QuotaPeriod,
};

export type BeneficiaryFilterMode = "all" | "ktp_only" | "umkm" | "inactive";

export type CommodityItem = {
  id: string;
  code: string;
  name: string;
  unit: string;
  defaultPrice: number;
  rtMaxQuota: number;
  umkmMaxQuota: number;
  rtMonthlyQuota: number | null;
  umkmMonthlyQuota: number | null;
  quotaPeriod: QuotaPeriod;
  requireOfficialKk: boolean;
  enableMapCompanion: boolean;
  isActive: boolean;
  hasOpenBatch: boolean;
};

export type ActiveBatchItem = {
  id: string;
  commodityId: string;
  commodityCode: string;
  commodityName: string;
  unit: string;
  batchName: string;
  initialStock: number;
  remainingStock: number;
  price: number;
  status: BatchStatus;
  quotaMode: QuotaMode;
  rtMaxQuota: number;
  umkmMaxQuota: number;
  rtMonthlyQuota: number | null;
  umkmMonthlyQuota: number | null;
  quotaPeriod: QuotaPeriod;
  requireOfficialKk: boolean;
  enableMapCompanion: boolean;
  openedByEmail: string | null;
  createdAt: string;
};

export type BatchSummaryOption = {
  id: string;
  batchName: string;
  commodityName: string;
  unit: string;
  status: BatchStatus;
  createdAt: string;
};

export type AdminBeneficiarySearchItem = {
  id: string;
  nik: string;
  noKk: string | null;
  nikLastFour: string;
  fullName: string;
  rtRw: string;
  address: string;
  nib: string;
  isRegisteredMap: boolean;
  category: BeneficiaryCategory;
  weeklyQuota: number;
  hasValidKk: boolean;
  quotaMode: QuotaMode;
  quotaPeriod: QuotaPeriod;
  maxQuota: number;
  usedQuota: number;
  remainingQuota: number;
  maxMonthlyQuota: number | null;
  usedInMonth: number;
  remainingMonth: number | null;
  limitedBy: "batch" | "month" | "none";
  nextAvailableLabel: string | null;
  enableMapCompanion: boolean;
  requireOfficialKk: boolean;
  requiresOfficialKkBlocked: boolean;
  unit: string;
  batchPrice: number;
  quotaLockMessage: string | null;
};

export type ManagedBeneficiaryItem = {
  id: string;
  nik: string;
  noKk: string | null;
  hasValidKk: boolean;
  fullName: string;
  rtRw: string;
  address: string;
  nib: string;
  isRegisteredMap: boolean;
  category: BeneficiaryCategory;
  weeklyQuota: number;
  isActive: boolean;
  createdAt: string;
};

export type SubsidyTransactionItem = {
  id: string;
  batchId: string;
  batchName: string;
  commodityName: string;
  commodityCode: string;
  unit: string;
  beneficiaryId: string;
  fullName: string;
  nik: string;
  noKk: string | null;
  rtRw: string;
  category: BeneficiaryCategory;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  operatorEmail: string | null;
  mapSyncStatus: MapSyncStatus;
  mapSyncedAt: string | null;
  mapSyncedByEmail: string | null;
  voidedAt: string | null;
  voidedByEmail: string | null;
  voidReason: string | null;
  createdAt: string;
};

export type SubsidyDashboardStats = {
  totalBeneficiaries: number;
  totalKk: number;
  distributedToday: number;
  revenueToday: number;
};

export type SubsidyTrendDay = {
  dateKey: string;
  label: string;
  fullDateLabel: string;
  units: number;
  revenue: number;
};

export type TransactionsReportData = {
  transactions: SubsidyTransactionItem[];
  totalTransactions: number;
  totalUnits: number;
  totalRevenue: number;
};

export type PendingMapTransactionItem = {
  id: string;
  beneficiaryId: string;
  fullName: string;
  nik: string;
  commodityName: string;
  unit: string;
  quantity: number;
  createdAt: string;
};

export type SubsidyWorkspaceInitialData = {
  commodities: CommodityItem[];
  activeBatches: ActiveBatchItem[];
  allBatches: BatchSummaryOption[];
  stats: SubsidyDashboardStats;
  trend7Days: SubsidyTrendDay[];
  recentTransactions: SubsidyTransactionItem[];
  pendingMapTransactions: PendingMapTransactionItem[];
};

export type PublicBatchCard = {
  id: string;
  batchName: string;
  commodityName: string;
  unit: string;
  price: number;
  remainingStock: number;
  initialStock: number;
  quotaMode: QuotaMode;
};

export type PublicCommodityQuota = {
  batchId: string;
  batchName: string;
  commodityName: string;
  unit: string;
  quotaMode: QuotaMode;
  quotaPeriod: QuotaPeriod;
  price: number;
  maxQuota: number;
  used: number;
  remaining: number;
  maxMonthlyQuota: number | null;
  usedInMonth: number;
  remainingMonth: number | null;
  nextAvailableLabel: string | null;
  requiresOfficialKkBlocked: boolean;
  remainingStock: number;
};

export type PublicQuotaFound = {
  fullName: string;
  nikMasked: string;
  rtRw: string;
  category: BeneficiaryCategory;
  hasKk: boolean;
  jelantahPoints?: number;
  quotas: PublicCommodityQuota[];
};
