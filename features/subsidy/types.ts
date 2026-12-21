import type {
  BatchStatus,
  BeneficiaryCategory,
  QuotaMode,
} from "../../db/schema.ts";
import type { KoperasiTimezone } from "../../lib/auth/modules.ts";

export type { BatchStatus, BeneficiaryCategory, KoperasiTimezone, QuotaMode };

export type BeneficiaryFilterMode = "all" | "ktp_only" | "umkm" | "inactive";

export type CommodityItem = {
  id: string;
  code: string;
  name: string;
  unit: string;
  defaultPrice: number;
  rtMaxQuota: number;
  umkmMaxQuota: number;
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
  category: BeneficiaryCategory;
  hasValidKk: boolean;
  quotaMode: QuotaMode;
  maxQuota: number;
  usedQuota: number;
  remainingQuota: number;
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

export type SubsidyWorkspaceInitialData = {
  commodities: CommodityItem[];
  activeBatches: ActiveBatchItem[];
  allBatches: BatchSummaryOption[];
  stats: SubsidyDashboardStats;
  trend7Days: SubsidyTrendDay[];
  recentTransactions: SubsidyTransactionItem[];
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
  price: number;
  maxQuota: number;
  used: number;
  remaining: number;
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
