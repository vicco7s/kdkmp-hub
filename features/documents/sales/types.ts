import type { SalesKeterangan } from "./helpers.ts";

export type { SalesKeterangan };

export type SalesProofKind = "setoran" | "struk" | "edc";

export type SalesReportItem = {
  id: string;
  koperasiId: string;
  reportDate: string;
  tunai: number;
  nonTunai: number;
  transfer: number;
  totalOmzet: number;
  selisih: number;
  keterangan: SalesKeterangan;
  buktiSetoranUrl: string | null;
  buktiStrukUrl: string | null;
  buktiEdcUrl: string | null;
  catatan: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SalesDriveConfigSummary = {
  webhookUrl: string;
  hasSecret: boolean;
  maskedSecret: string;
  isConfigured: boolean;
};

export type UploadSalesProofResult = {
  fileId: string;
  url: string;
  proofKind: SalesProofKind;
};

export type TestSalesDriveResult = {
  connected: boolean;
  detail: string;
};

export type ListSalesReportsResult = {
  items: SalesReportItem[];
  availableMonths: string[];
};
