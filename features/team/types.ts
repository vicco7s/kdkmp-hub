import type {
  KoperasiRole,
  MembershipStatus,
} from "@/lib/auth/modules";

export type TeamMemberItem = {
  membershipId: string;
  userId: string;
  email: string;
  fullName: string;
  userIsActive: boolean;
  role: KoperasiRole;
  status: MembershipStatus;
  joinedAt: string;
  claimedAt: string | null;
  updatedAt: string;
};

export type TeamInviteItem = {
  id: string;
  email: string;
  fullName: string;
  role: KoperasiRole;
  invitedByEmail: string;
  createdAt: string;
};
