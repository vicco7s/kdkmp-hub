import type { CreditEntryType } from "../../lib/auth/modules.ts";
import { isValidNoKk } from "./helpers.ts";
import type {
  FamilyMemberKkStatus,
  ScannedFamilyMember,
  VisionScanDocumentType,
} from "./vision-types.ts";

export const MAX_IDENTITY_IMAGE_LENGTH = 2_000_000;
export const MAX_CANVAS_BASE64_LENGTH = 1_850_000;
export const DEFAULT_VISION_MODEL = "qwen/qwen3-vl-30b-a3b-instruct";
export const VISION_KK_FALLBACK_MODELS = [
  "qwen/qwen3-vl-235b-a22b-instruct",
  "openai/gpt-4.1-mini",
] as const;
export const VISION_SCAN_COOLDOWN_MS = 5_000;
export const VISION_SCAN_CACHE_TTL_MS = 10 * 60_000;
export const MAX_CREDIT_ADJUSTMENT_ABS = 1_000_000;

export const IDENTITY_DOCUMENT_PROMPT = `Ekstrak data KTP atau Kartu Keluarga (KK) Indonesia.
- Jika foto adalah KTP (doc_type="KTP"): WAJIB isi "no_kk": "" dan "family_members": []. Jangan pernah memasukkan pemegang KTP ke family_members.
- Jika foto adalah Kartu Keluarga (doc_type="KK"): isi "no_kk" 16 digit, dan WAJIB urutkan "family_members" dimulai dari Kepala Keluarga di index 0, diikuti Istri/Suami, lalu Anak; jadikan NIK & Nama Kepala Keluarga sebagai nik & full_name utama.
- Untuk "address", ekstrak hanya bagian alamat jalan/dusun/blok/nomor rumah secara ringkas (tanpa mengulang provinsi, kabupaten/kota, kecamatan, atau RT/RW).
Output HANYA JSON valid:
{
  "doc_type": "KTP" | "KK",
  "no_kk": "16 digit (wajib kosong jika KTP)",
  "nik": "16 digit (NIK KTP, atau NIK Kepala Keluarga jika KK)",
  "full_name": "NAMA LENGKAP (Kepala Keluarga jika KK)",
  "rt_rw": "RT xxx / RW xxx",
  "address": "JL. / DUSUN / BLOK (tanpa provinsi/kab/kec)",
  "family_members": [{"nik": "16 digit", "full_name": "NAMA", "hubungan": "Kepala Keluarga/Istri/Anak"}]
}`;

export const KTP_KK_COMBINED_PROMPT = `Foto ini berisi dua dokumen identitas Indonesia: satu Kartu Keluarga (KK) dan satu KTP dalam posisi bebas (bisa bertumpuk atas-bawah, KTP di atas KK, KK di atas KTP, maupun kiri-kanan).
Tugas Anda HANYA membaca data ringkas untuk pendaftaran 1 warga:
- Cari judul besar "KARTU KELUARGA" di mana pun posisinya pada foto, lalu baca angka tepat di bawahnya ("No. XXXXXXXXXXXXXXXX", tepat 16 digit) sebagai "no_kk".
- Cari kartu KTP (yang memiliki foto wajah serta label "NIK", "Nama", "Alamat", "RT/RW"), lalu baca "nik" (16 digit), "full_name", "address" (jalan/dusun/blok/desa singkat tanpa provinsi/kab/kec), dan "rt_rw" dari KTP (gunakan header KK hanya sebagai cadangan jika alamat/RT-RW di KTP pudar).
- WAJIB isi "doc_type": "KTP_KK" dan "family_members": [] (jangan membaca seluruh tabel anggota KK).
Output HANYA JSON valid:
{
  "doc_type": "KTP_KK",
  "no_kk": "16 digit tepat di bawah judul KARTU KELUARGA",
  "nik": "16 digit dari KTP",
  "full_name": "NAMA LENGKAP DARI KTP",
  "rt_rw": "RT xxx / RW xxx",
  "address": "JL. / DUSUN / BLOK (tanpa provinsi/kab/kec)",
  "family_members": []
}`;

const BASE64_IMAGE_DATA_URL_REGEX =
  /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

/** Validates `entryType` sign rules and safe bounds for AI Scan credit ledger adjustments. */
export function validateCreditAdjustmentSign(
  entryType: CreditEntryType,
  delta: number,
): { ok: true } | { ok: false; message: string } {
  if (!Number.isSafeInteger(delta) || delta === 0) {
    return {
      ok: false,
      message: "Jumlah penyesuaian kredit harus bilangan bulat dan tidak boleh 0.",
    };
  }

  if (Math.abs(delta) > MAX_CREDIT_ADJUSTMENT_ABS) {
    return {
      ok: false,
      message: `Jumlah penyesuaian kredit melebihi batas maksimal (${MAX_CREDIT_ADJUSTMENT_ABS.toLocaleString("id-ID")}).`,
    };
  }

  if (entryType === "SCAN_USAGE" && delta >= 0) {
    return {
      ok: false,
      message: "Pemakaian kredit AI Scan (SCAN_USAGE) wajib bernilai negatif.",
    };
  }

  if ((entryType === "TOPUP" || entryType === "REFUND") && delta <= 0) {
    return {
      ok: false,
      message: `Transaksi kredit ${entryType} wajib bernilai positif.`,
    };
  }

  return { ok: true };
}

/** Validates base64 image data URL format and max length for server action uploads. */
export function isValidBase64ImageDataUrl(raw: string): boolean {
  if (typeof raw !== "string" || raw.length === 0) {
    return false;
  }
  if (raw.length > MAX_IDENTITY_IMAGE_LENGTH) {
    return false;
  }
  return BASE64_IMAGE_DATA_URL_REGEX.test(raw);
}

/** Returns adaptive canvas resize & JPEG quality ladder for KTP, combined KTP+KK, or A4 KK scans. */
export function buildCanvasEncodeLadder(
  scanType: VisionScanDocumentType,
): { maxDimension: number; quality: number }[] {
  if (scanType === "kk") {
    return [
      { maxDimension: 1600, quality: 0.88 },
      { maxDimension: 1600, quality: 0.76 },
      { maxDimension: 1600, quality: 0.64 },
      { maxDimension: 1280, quality: 0.72 },
      { maxDimension: 1000, quality: 0.62 },
      { maxDimension: 800, quality: 0.5 },
    ];
  }
  if (scanType === "ktp_kk") {
    return [
      { maxDimension: 1600, quality: 0.88 },
      { maxDimension: 1600, quality: 0.76 },
      { maxDimension: 1400, quality: 0.72 },
      { maxDimension: 1200, quality: 0.64 },
      { maxDimension: 960, quality: 0.55 },
    ];
  }
  return [
    { maxDimension: 1000, quality: 0.85 },
    { maxDimension: 1000, quality: 0.72 },
    { maxDimension: 1000, quality: 0.6 },
    { maxDimension: 800, quality: 0.55 },
    { maxDimension: 680, quality: 0.45 },
  ];
}

export function cleanDigits(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\D/g, "");
}

function toCleanText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

/** Extracts the first JSON object from a Vision model response (resilient to code fences). */
export function extractJsonObject(rawContent: string): unknown {
  const match = rawContent.match(/\{[\s\S]*\}/);
  if (!match) {
    throw new Error("JSON tidak ditemukan.");
  }
  return JSON.parse(match[0]);
}

/** Ordering priority for KK members: Kepala Keluarga (0), Istri/Suami (1), Anak (2), other (3). */
export function getHubunganPriority(hubungan: string): number {
  const h = hubungan.toLowerCase();
  if (h.includes("kepala")) return 0;
  if (h.includes("istri") || h.includes("suami")) return 1;
  if (h.includes("anak")) return 2;
  return 3;
}

type RawVisionFamilyMember = {
  nik?: unknown;
  full_name?: unknown;
  hubungan?: unknown;
};

/**
 * Classifies KTP vs KK extractions deterministically and tags each member against
 * existing tenant `beneficiaries` rows without exposing any other KK's full number.
 */
export function classifyScannedIdentityDocument(input: {
  scanType?: VisionScanDocumentType;
  rawDocType: unknown;
  rawNik: unknown;
  rawNoKk: unknown;
  rawFullName: unknown;
  rawRtRw: unknown;
  rawAddress?: unknown;
  rawFamilyMembers: unknown;
  existingNoKkByNik: ReadonlyMap<string, string | null>;
}): {
  docType: "KTP" | "KK" | "KTP_KK";
  noKk: string;
  nik: string;
  fullName: string;
  rtRw: string;
  address: string;
  familyMembers: ScannedFamilyMember[];
  existingNikStatus?: "new" | "ktp_only" | "valid_kk";
} {
  const seenNik = new Set<string>();
  const dedupedMembers = (
    Array.isArray(input.rawFamilyMembers)
      ? (input.rawFamilyMembers as RawVisionFamilyMember[])
      : []
  )
    .slice(0, 20)
    .map((member) => {
      const item = member ?? {};
      const memberNik = cleanDigits(item.nik).slice(0, 16);
      return {
        nik: memberNik,
        fullName: toCleanText(item.full_name, 120).toUpperCase(),
        hubungan: toCleanText(item.hubungan, 40),
      };
    })
    .filter((member) => {
      if (!member.nik || !member.fullName || seenNik.has(member.nik)) {
        return false;
      }
      seenNik.add(member.nik);
      return true;
    });

  const normalizedRawDocType = String(input.rawDocType ?? "")
    .trim()
    .toUpperCase();
  const isCombined =
    input.scanType === "ktp_kk" || normalizedRawDocType === "KTP_KK";
  const docType: "KTP" | "KK" | "KTP_KK" = isCombined
    ? "KTP_KK"
    : normalizedRawDocType === "KK" || dedupedMembers.length > 1
      ? "KK"
      : "KTP";

  const parsedNik = cleanDigits(input.rawNik).slice(0, 16);
  const parsedNoKk = cleanDigits(input.rawNoKk).slice(0, 16);
  const parsedFullName = toCleanText(input.rawFullName, 120).toUpperCase();
  const rtRw = toCleanText(input.rawRtRw, 40).toUpperCase();
  const address = toCleanText(input.rawAddress, 200);

  if (docType === "KTP_KK") {
    const firstMember = dedupedMembers[0];
    const nik = parsedNik || firstMember?.nik || "";
    const fullName = parsedFullName || firstMember?.fullName || "";
    const hasRecord = nik ? input.existingNoKkByNik.has(nik) : false;
    const existingNoKk = nik ? (input.existingNoKkByNik.get(nik) ?? null) : null;
    const hasValidExistingKk = isValidNoKk(existingNoKk);

    return {
      docType: "KTP_KK",
      noKk: isValidNoKk(parsedNoKk)
        ? parsedNoKk
        : hasValidExistingKk
          ? existingNoKk
          : "",
      nik,
      fullName,
      rtRw,
      address,
      familyMembers: [],
      existingNikStatus: !hasRecord
        ? "new"
        : hasValidExistingKk
          ? "valid_kk"
          : "ktp_only",
    };
  }

  if (docType === "KTP") {
    const firstMember = dedupedMembers[0];
    const nik = parsedNik || firstMember?.nik || "";
    const fullName = parsedFullName || firstMember?.fullName || "";
    const hasRecord = nik ? input.existingNoKkByNik.has(nik) : false;
    const existingNoKk = nik ? (input.existingNoKkByNik.get(nik) ?? null) : null;
    const hasValidExistingKk = isValidNoKk(existingNoKk);

    return {
      docType: "KTP",
      noKk: hasValidExistingKk ? existingNoKk : "",
      nik,
      fullName,
      rtRw,
      address,
      familyMembers: [],
      existingNikStatus: !hasRecord
        ? "new"
        : hasValidExistingKk
          ? "valid_kk"
          : "ktp_only",
    };
  }

  const sortedMembers = [...dedupedMembers].sort(
    (a, b) => getHubunganPriority(a.hubungan) - getHubunganPriority(b.hubungan),
  );
  if (sortedMembers.length > 0 && !sortedMembers[0]?.hubungan) {
    sortedMembers[0] = {
      nik: sortedMembers[0].nik,
      fullName: sortedMembers[0].fullName,
      hubungan: "Kepala Keluarga",
    };
  }

  const familyMembers: ScannedFamilyMember[] = sortedMembers.map((member) => {
    const existsInDb = input.existingNoKkByNik.has(member.nik);
    const existingNoKk = input.existingNoKkByNik.get(member.nik) ?? null;

    let kkStatus: FamilyMemberKkStatus = "new";
    let existingNoKkLastFour: string | undefined;
    let defaultSelected = true;

    if (existsInDb) {
      if (!isValidNoKk(existingNoKk)) {
        kkStatus = "ktp_only";
        defaultSelected = true;
      } else if (parsedNoKk && existingNoKk === parsedNoKk) {
        kkStatus = "same_kk";
        defaultSelected = true;
      } else {
        kkStatus = "other_valid_kk";
        existingNoKkLastFour = existingNoKk.slice(-4);
        defaultSelected = false;
      }
    }

    return {
      nik: member.nik,
      fullName: member.fullName,
      hubungan: member.hubungan,
      alreadyRegistered: existsInDb,
      kkStatus,
      ...(existingNoKkLastFour ? { existingNoKkLastFour } : {}),
      defaultSelected,
    };
  });

  const headMember = familyMembers[0];
  return {
    docType: "KK",
    noKk: parsedNoKk,
    nik: headMember?.nik || parsedNik,
    fullName: headMember?.fullName || parsedFullName,
    rtRw,
    address,
    familyMembers,
  };
}

/** Builds an OpenRouter chat-completions payload with strict Zero Data Retention flags. */
export function buildVisionOpenRouterRequestBody(input: {
  scanType: VisionScanDocumentType;
  base64Image: string;
  configuredModel?: string;
  configuredKkModel?: string;
}) {
  const ktpModel = input.configuredModel?.trim() || DEFAULT_VISION_MODEL;
  const kkPrimaryModel = input.configuredKkModel?.trim() || ktpModel;
  const isKk = input.scanType === "kk";
  const isCombined = input.scanType === "ktp_kk";
  const useStrongModel = isKk || isCombined;
  const model = useStrongModel ? kkPrimaryModel : ktpModel;

  const promptText = isCombined
    ? KTP_KK_COMBINED_PROMPT
    : isKk
      ? `Dokumen ini dipilih sebagai Kartu Keluarga (KK). Baca no_kk 16 digit dan seluruh baris anggota di tabel secara teliti tanpa terlewat.\n${IDENTITY_DOCUMENT_PROMPT}`
      : IDENTITY_DOCUMENT_PROMPT;

  const fallbackModels = useStrongModel
    ? [...new Set([kkPrimaryModel, ...VISION_KK_FALLBACK_MODELS])]
    : undefined;

  return {
    model,
    ...(fallbackModels ? { models: fallbackModels } : {}),
    temperature: 0,
    max_tokens: isKk ? 1500 : isCombined ? 700 : 800,
    provider: { data_collection: "deny" as const, zdr: true as const },
    messages: [
      {
        role: "user" as const,
        content: [
          { type: "text" as const, text: promptText },
          {
            type: "image_url" as const,
            image_url: {
              url: input.base64Image,
              detail: useStrongModel ? ("high" as const) : ("auto" as const),
            },
          },
        ],
      },
    ],
  };
}

/** Checks per-user cooldown between consecutive uncached Vision AI scans. */
export function checkVisionScanCooldown(
  lastScanByKey: ReadonlyMap<string, number>,
  key: string,
  nowMs: number,
  cooldownMs = VISION_SCAN_COOLDOWN_MS,
): { allowed: boolean; waitSeconds: number } {
  const lastMs = lastScanByKey.get(key);
  if (lastMs === undefined) {
    return { allowed: true, waitSeconds: 0 };
  }
  const elapsed = nowMs - lastMs;
  if (elapsed >= cooldownMs) {
    return { allowed: true, waitSeconds: 0 };
  }
  return {
    allowed: false,
    waitSeconds: Math.max(1, Math.ceil((cooldownMs - elapsed) / 1000)),
  };
}

/** Records the latest scan timestamp and bounds map growth. */
export function touchVisionScanCooldown(
  lastScanByKey: Map<string, number>,
  key: string,
  nowMs: number,
  maxEntries = 500,
): void {
  if (lastScanByKey.size >= maxEntries && !lastScanByKey.has(key)) {
    const oldestKey = lastScanByKey.keys().next().value;
    if (oldestKey !== undefined) {
      lastScanByKey.delete(oldestKey);
    }
  }
  lastScanByKey.set(key, nowMs);
}
