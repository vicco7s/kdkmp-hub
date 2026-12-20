import type { BeneficiaryCategory, JelantahEntryType } from "../../db/schema.ts";

export type { BeneficiaryCategory, JelantahEntryType };

export type JelantahSettingsData = {
  pointsPerLiter: number;
  minRedeemPoints: number;
  updatedAt: string;
  updatedByEmail: string | null;
};

export type JelantahRewardItem = {
  id: string;
  name: string;
  unit: string;
  pointsCost: number;
  stock: number;
  isActive: boolean;
};

export type JelantahMemberResult = {
  id: string;
  fullName: string;
  nik: string;
  nikLastFour: string;
  rtRw: string;
  category: BeneficiaryCategory;
  pointBalance: number;
};

export type JelantahLedgerEntry = {
  id: string;
  beneficiaryId: string;
  fullName: string;
  nikLastFour: string;
  entryType: JelantahEntryType;
  liters: number | null;
  rateSnapshot: number | null;
  rewardItemName: string | null;
  rewardQty: number | null;
  points: number;
  operatorEmail: string | null;
  createdAt: string;
  voidedAt: string | null;
  voidedByEmail: string | null;
  voidReason: string | null;
};

export type JelantahCollectorSale = {
  id: string;
  liters: number;
  pricePerLiter: number;
  totalAmount: number;
  buyerName: string | null;
  note: string | null;
  operatorEmail: string | null;
  createdAt: string;
  voidedAt: string | null;
  voidedByEmail: string | null;
};

export type JelantahSummaryStats = {
  warehouseLiters: number;
  circulatingPoints: number;
  collectorRevenue: number;
  totalDepositedLiters: number;
  totalSoldLiters: number;
};

export type JelantahWorkspaceInitialData = {
  settings: JelantahSettingsData;
  rewards: JelantahRewardItem[];
  summary: JelantahSummaryStats;
  recentEntries: JelantahLedgerEntry[];
  collectorSales: JelantahCollectorSale[];
};
