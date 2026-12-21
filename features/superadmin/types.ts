import type {
  CreditEntryType,
  EnabledModules,
  KoperasiRole,
  KoperasiTimezone,
  MembershipStatus,
} from "@/lib/auth/modules";

export type KoperasiOption = {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
};

export type KoperasiSummaryItem = {
  id: string;
  name: string;
  slug: string;
  address: string;
  logoUrl: string | null;
  timezone: KoperasiTimezone;
  isActive: boolean;
  enabledModules: EnabledModules;
  aiScanCredits: number;
  memberCount: number;
  activeMemberCount: number;
  stbCount: number;
  createdAt: string;
  updatedAt: string;
};

export type PendingUserItem = {
  userId: string;
  email: string;
  fullName: string;
  requestedKoperasiName: string;
  isActive: boolean;
  createdAt: string;
  pendingInviteKoperasiName: string | null;
  pendingInviteRole: KoperasiRole | null;
};

export type ManagedUserItem = {
  membershipId: string;
  userId: string;
  email: string;
  fullName: string;
  userIsActive: boolean;
  koperasiId: string;
  koperasiName: string;
  koperasiSlug: string;
  koperasiIsActive: boolean;
  role: KoperasiRole;
  status: MembershipStatus;
  updatedAt: string;
};

export type CreditKoperasiCardItem = {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  aiScanCredits: number;
  aiScanModuleEnabled: boolean;
  timezone: KoperasiTimezone;
};

export type CreditLedgerItem = {
  id: string;
  koperasiId: string;
  koperasiName: string;
  koperasiSlug: string;
  koperasiTimezone: KoperasiTimezone;
  delta: number;
  balanceAfter: number;
  entryType: CreditEntryType;
  note: string;
  actorEmail: string;
  createdAt: string;
};
