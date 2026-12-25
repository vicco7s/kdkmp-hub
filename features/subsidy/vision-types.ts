export type VisionScanDocumentType = "ktp" | "kk" | "ktp_kk";

export type FamilyMemberKkStatus =
  | "new"
  | "ktp_only"
  | "same_kk"
  | "other_valid_kk";

export type ScannedFamilyMember = {
  nik: string;
  fullName: string;
  hubungan: string;
  alreadyRegistered: boolean;
  kkStatus: FamilyMemberKkStatus;
  existingNoKkLastFour?: string;
  defaultSelected: boolean;
};

export type IdentityDocumentScanResult = {
  docType: "KTP" | "KK" | "KTP_KK";
  noKk: string;
  nik: string;
  fullName: string;
  rtRw: string;
  address: string;
  familyMembers: ScannedFamilyMember[];
  existingNikStatus?: "new" | "ktp_only" | "valid_kk";
  cached: boolean;
  creditsRemaining: number;
};
