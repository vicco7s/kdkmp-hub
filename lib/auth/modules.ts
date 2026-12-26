export type ModuleKey =
  | "dokumen"
  | "subsidi_warga"
  | "bank_jelantah"
  | "ai_scan"
  | "ai_assistant"
  | "sales_report";

export type EnabledModules = Record<ModuleKey, boolean>;

export const MODULE_KEYS: readonly ModuleKey[] = [
  "dokumen",
  "subsidi_warga",
  "bank_jelantah",
  "ai_scan",
  "ai_assistant",
  "sales_report",
] as const;

export const DEFAULT_ENABLED_MODULES: EnabledModules = {
  dokumen: true,
  subsidi_warga: false,
  bank_jelantah: false,
  ai_scan: false,
  ai_assistant: false,
  sales_report: false,
};

export const MODULE_META: Record<
  ModuleKey,
  {
    label: string;
    shortLabel: string;
    subtitle: string;
    phase: 1 | 2;
    pathSegment?: string;
  }
> = {
  dokumen: {
    label: "Dokumen & Surat",
    shortLabel: "Dokumen",
    subtitle: "Arsip & cetak STB Agrinas",
    phase: 1,
    pathSegment: "dokumen",
  },
  subsidi_warga: {
    label: "Subsidi & Warga",
    shortLabel: "Subsidi",
    subtitle: "Data warga & distribusi subsidi",
    phase: 2,
    pathSegment: "subsidi",
  },
  bank_jelantah: {
    label: "Bank Jelantah",
    shortLabel: "Jelantah",
    subtitle: "Setoran & saldo jelantah warga",
    phase: 2,
    pathSegment: "jelantah",
  },
  ai_scan: {
    label: "AI Scan",
    shortLabel: "AI Scan",
    subtitle: "OCR KTP/KK & Surat Jalan berbasis kredit",
    phase: 2,
  },
  ai_assistant: {
    label: "AI Asisten",
    shortLabel: "AI Asisten",
    subtitle: "Draft pengumuman WA & rekap operasional",
    phase: 2,
  },
  sales_report: {
    label: "Laporan Sales",
    shortLabel: "Sales",
    subtitle: "Backup laporan harian & bukti Google Drive",
    phase: 2,
  },
};

export type KoperasiRole = "ADMIN" | "PEGAWAI";
export type GlobalRole = "SUPERADMIN" | "USER";
export type MembershipStatus = "ACTIVE" | "DISABLED";
export type InviteStatus = "PENDING" | "CLAIMED" | "REVOKED";
export type CreditEntryType = "TOPUP" | "ADJUSTMENT" | "SCAN_USAGE" | "REFUND";
export type KoperasiTimezone =
  | "Asia/Jakarta"
  | "Asia/Makassar"
  | "Asia/Jayapura";

export const TIMEZONE_LABELS: Record<KoperasiTimezone, string> = {
  "Asia/Jakarta": "WIB",
  "Asia/Makassar": "WITA",
  "Asia/Jayapura": "WIT",
};

/**
 * Safely normalizes an unknown JSONB payload into a complete EnabledModules map,
 * preserving valid booleans and falling back to DEFAULT_ENABLED_MODULES.
 */
export function parseEnabledModules(raw: unknown): EnabledModules {
  const result: EnabledModules = { ...DEFAULT_ENABLED_MODULES };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return result;
  }

  const record = raw as Record<string, unknown>;
  for (const key of MODULE_KEYS) {
    if (typeof record[key] === "boolean") {
      result[key] = record[key];
    }
  }
  return result;
}

/**
 * Returns true if the requested module switch is enabled.
 */
export function isModuleEnabled(
  modules: EnabledModules,
  key: ModuleKey,
): boolean {
  return modules[key] === true;
}
