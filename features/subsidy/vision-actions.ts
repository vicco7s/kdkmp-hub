"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { adjustAiScanCreditsTx } from "@/db/operations";
import { beneficiaries, koperasis } from "@/db/schema";
import { requireKoperasiActionAccess } from "@/lib/auth/guards";
import { isModuleEnabled } from "@/lib/auth/modules";
import type { ActionResult } from "@/lib/format";
import {
  DEFAULT_VISION_MODEL,
  VISION_SCAN_CACHE_TTL_MS,
  VISION_SCAN_COOLDOWN_MS,
  buildVisionOpenRouterRequestBody,
  checkVisionScanCooldown,
  classifyScannedIdentityDocument,
  cleanDigits,
  extractJsonObject,
  isValidBase64ImageDataUrl,
  touchVisionScanCooldown,
} from "./vision-helpers";
import type {
  IdentityDocumentScanResult,
  VisionScanDocumentType,
} from "./vision-types";

const visionScanLastAtByKey = new Map<string, number>();
const visionScanParsedCache = new Map<
  string,
  { parsed: Record<string, unknown>; expiresAt: number }
>();

function pruneVisionParsedCache(nowMs: number): void {
  for (const [key, entry] of visionScanParsedCache.entries()) {
    if (entry.expiresAt <= nowMs) {
      visionScanParsedCache.delete(key);
    }
  }
  while (visionScanParsedCache.size >= 100) {
    const oldestKey = visionScanParsedCache.keys().next().value;
    if (oldestKey === undefined) break;
    visionScanParsedCache.delete(oldestKey);
  }
}

function getFormString(formData: FormData, key: string): string {
  const val = formData.get(key);
  return typeof val === "string" ? val : "";
}

function revalidateCreditPaths(slug: string): void {
  revalidatePath(`/k/${slug}/subsidi`);
  revalidatePath("/superadmin/kredit-ai");
  revalidatePath("/superadmin");
}

/**
 * Reads a grayscale KTP/KK photo via a Zero Data Retention Vision AI endpoint.
 * - Strictly NEVER stores images in DB, Object Storage, filesystem, or server logs.
 * - Deducts 1 credit atomically before calling the provider and auto-refunds on failure.
 * - Reuses a 10-minute RAM cache keyed by `(koperasiId, scanType, sha256(base64Image))`.
 */
export async function scanIdentityDocumentAction(
  formData: FormData,
): Promise<ActionResult<IdentityDocumentScanResult>> {
  const requestedSlug = getFormString(formData, "requestedSlug").trim();
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "ai_scan",
  });
  if (!access.ok) {
    return { success: false, message: access.response.message, data: null };
  }

  if (!isModuleEnabled(access.ctx.koperasi.enabledModules, "subsidi_warga")) {
    return {
      success: false,
      message: "Modul Subsidi & Warga belum aktif untuk KDKMP ini.",
      data: null,
    };
  }

  const base64Image = getFormString(formData, "base64Image");
  const rawDocType = getFormString(formData, "documentType").trim().toLowerCase();
  const scanType: VisionScanDocumentType = rawDocType === "kk" ? "kk" : "ktp";

  if (!isValidBase64ImageDataUrl(base64Image)) {
    return {
      success: false,
      message:
        "Format atau ukuran foto tidak valid. Gunakan foto JPEG/PNG/WebP di bawah 2 MB.",
      data: null,
    };
  }

  const koperasiId = access.ctx.koperasi.id;
  const slug = access.ctx.koperasi.slug;
  const userId = access.ctx.user.userId;
  const userEmail = access.ctx.user.email;

  const nowMs = Date.now();
  pruneVisionParsedCache(nowMs);
  const imageHash = createHash("sha256")
    .update(`${koperasiId}:${scanType}:${base64Image}`)
    .digest("hex");
  const cachedEntry = visionScanParsedCache.get(imageHash);

  let parsed: Record<string, unknown>;
  let cached = false;
  let creditsRemaining = access.ctx.koperasi.aiScanCredits;

  if (cachedEntry && cachedEntry.expiresAt > nowMs) {
    parsed = cachedEntry.parsed;
    cached = true;
  } else {
    const cooldownKey = `${koperasiId}:${userId}`;
    const cooldown = checkVisionScanCooldown(
      visionScanLastAtByKey,
      cooldownKey,
      nowMs,
      VISION_SCAN_COOLDOWN_MS,
    );
    if (!cooldown.allowed) {
      return {
        success: false,
        message: `Tunggu ${cooldown.waitSeconds} detik sebelum memindai foto baru lagi.`,
        data: null,
      };
    }

    const baseUrl = process.env.AI_VISION_PROVIDER?.trim();
    const apiKey = process.env.AI_VISION_API_KEY?.trim();
    if (!baseUrl || !apiKey) {
      return {
        success: false,
        message: "Konfigurasi Vision AI belum lengkap di server.",
        data: null,
      };
    }

    // Atomically deduct 1 credit BEFORE calling external provider.
    const deduction = await db.transaction((tx) =>
      adjustAiScanCreditsTx(tx, {
        koperasiId,
        delta: -1,
        entryType: "SCAN_USAGE",
        note: `AI Scan ${scanType.toUpperCase()}`,
        actorUserId: userId,
        actorEmail: userEmail,
      }),
    );

    if (!deduction.ok) {
      return {
        success: false,
        message:
          "Saldo kredit AI Scan habis atau tidak mencukupi. Hubungi Superadmin untuk top-up kredit.",
        data: null,
      };
    }

    creditsRemaining = deduction.balanceAfter;
    touchVisionScanCooldown(visionScanLastAtByKey, cooldownKey, nowMs);

    const refundScanCredit = async (reason: string): Promise<void> => {
      try {
        const refund = await db.transaction((tx) =>
          adjustAiScanCreditsTx(tx, {
            koperasiId,
            delta: 1,
            entryType: "REFUND",
            note: reason,
            actorUserId: userId,
            actorEmail: userEmail,
          }),
        );
        if (refund.ok) {
          creditsRemaining = refund.balanceAfter;
        }
      } catch {
        // Never leak internal error details or PII.
      }
      revalidateCreditPaths(slug);
    };

    const requestBody = buildVisionOpenRouterRequestBody({
      scanType,
      base64Image,
      configuredModel: process.env.AI_VISION_MODEL?.trim() || DEFAULT_VISION_MODEL,
      configuredKkModel: process.env.AI_VISION_KK_MODEL?.trim(),
    });

    let content: unknown;
    try {
      const response = await fetch(
        `${baseUrl.replace(/\/+$/, "")}/chat/completions`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(requestBody),
          cache: "no-store",
          signal: AbortSignal.timeout(60_000),
        },
      );

      if (!response.ok) {
        await refundScanCredit(`Refund otomatis: HTTP ${response.status} pada AI Scan`);
        const message =
          response.status === 404
            ? "Endpoint Zero Data Retention (ZDR) untuk model Vision ini sedang tidak tersedia sementara. Kredit Anda telah dikembalikan."
            : response.status === 429
              ? "Antrean Vision AI sedang sibuk. Kredit Anda telah dikembalikan, silakan coba beberapa detik lagi."
              : `Vision AI menolak permintaan (HTTP ${response.status}). Kredit Anda telah dikembalikan.`;
        return { success: false, message, data: null };
      }

      const payload = (await response.json()) as {
        choices?: { message?: { content?: unknown } }[];
      };
      content = payload.choices?.[0]?.message?.content;
    } catch {
      await refundScanCredit("Refund otomatis: koneksi/timeout AI Scan");
      return {
        success: false,
        message:
          "Vision AI tidak merespons. Kredit Anda telah dikembalikan, silakan coba lagi.",
        data: null,
      };
    }

    const rawText =
      typeof content === "string"
        ? content
        : Array.isArray(content)
          ? content
              .map((part) =>
                part && typeof part === "object" && "text" in part
                  ? String(part.text)
                  : "",
              )
              .join("")
          : "";

    try {
      const json = extractJsonObject(rawText);
      if (!json || typeof json !== "object") {
        throw new Error("Bukan objek JSON.");
      }
      parsed = json as Record<string, unknown>;
    } catch {
      await refundScanCredit("Refund otomatis: output JSON AI Scan tidak valid");
      return {
        success: false,
        message:
          "Hasil pembacaan dokumen tidak dapat diproses. Kredit Anda telah dikembalikan, silakan foto ulang lebih jelas.",
        data: null,
      };
    }

    const hasAnyField =
      Boolean(parsed.nik) ||
      Boolean(parsed.no_kk) ||
      Boolean(parsed.full_name) ||
      (Array.isArray(parsed.family_members) && parsed.family_members.length > 0);

    if (!hasAnyField) {
      await refundScanCredit("Refund otomatis: dokumen tidak terbaca");
      return {
        success: false,
        message:
          "Data KTP/KK tidak terbaca. Kredit Anda telah dikembalikan, pastikan foto terang, fokus, dan tidak terpotong.",
        data: null,
      };
    }

    // Cache only parsed metadata (never the image).
    visionScanParsedCache.set(imageHash, {
      parsed,
      expiresAt: Date.now() + VISION_SCAN_CACHE_TTL_MS,
    });
  }

  // Fresh tenant-scoped lookup against existing citizens (only nik & noKk).
  const candidateNiksSet = new Set<string>();
  const primaryNikDigits = cleanDigits(parsed.nik).slice(0, 16);
  if (/^\d{16}$/.test(primaryNikDigits)) {
    candidateNiksSet.add(primaryNikDigits);
  }
  if (Array.isArray(parsed.family_members)) {
    for (const member of parsed.family_members.slice(0, 20)) {
      const item = (member ?? {}) as Record<string, unknown>;
      const memberNik = cleanDigits(item.nik).slice(0, 16);
      if (/^\d{16}$/.test(memberNik)) {
        candidateNiksSet.add(memberNik);
      }
    }
  }

  const existingNoKkByNik = new Map<string, string | null>();
  if (candidateNiksSet.size > 0) {
    const existingRows = await db
      .select({
        nik: beneficiaries.nik,
        noKk: beneficiaries.noKk,
      })
      .from(beneficiaries)
      .where(
        and(
          eq(beneficiaries.koperasiId, koperasiId),
          inArray(beneficiaries.nik, [...candidateNiksSet]),
        ),
      );
    for (const row of existingRows) {
      existingNoKkByNik.set(row.nik, row.noKk);
    }
  }

  if (cached) {
    const [freshKop] = await db
      .select({ aiScanCredits: koperasis.aiScanCredits })
      .from(koperasis)
      .where(eq(koperasis.id, koperasiId))
      .limit(1);
    if (freshKop) {
      creditsRemaining = freshKop.aiScanCredits;
    }
  } else {
    revalidateCreditPaths(slug);
  }

  const classified = classifyScannedIdentityDocument({
    rawDocType: parsed.doc_type,
    rawNik: parsed.nik,
    rawNoKk: parsed.no_kk,
    rawFullName: parsed.full_name,
    rawRtRw: parsed.rt_rw,
    rawFamilyMembers: parsed.family_members,
    existingNoKkByNik,
  });

  if (!classified.nik && !classified.noKk && !classified.fullName) {
    return {
      success: false,
      message:
        "Data KTP/KK tidak terbaca. Pastikan foto terang, fokus, dan tidak terpotong.",
      data: null,
    };
  }

  let message = cached
    ? "Data diambil dari cache scan (tidak memotong kredit)."
    : "Dokumen berhasil dipindai.";

  if (classified.docType === "KK") {
    const upgradeCount = classified.familyMembers.filter(
      (m) => m.kkStatus === "ktp_only",
    ).length;
    const otherKkCount = classified.familyMembers.filter(
      (m) => m.kkStatus === "other_valid_kk",
    ).length;
    const notes: string[] = [];
    if (upgradeCount > 0) {
      notes.push(`${upgradeCount} data KTP Saja siap di-upgrade`);
    }
    if (otherKkCount > 0) {
      notes.push(`${otherKkCount} tercatat di KK lain (tidak dicentang otomatis)`);
    }
    message = `KK terbaca: ${classified.familyMembers.length} anggota${notes.length > 0 ? ` (${notes.join("; ")})` : ""}.${cached ? " (cache, 0 kredit)" : ""}`;
  } else if (classified.existingNikStatus === "valid_kk") {
    message = `KTP terbaca: NIK sudah tercatat dalam KK Terdaftar.${cached ? " (cache, 0 kredit)" : ""}`;
  } else if (classified.existingNikStatus === "ktp_only") {
    message = `KTP terbaca: NIK sudah terdaftar sebagai KTP Saja.${cached ? " (cache, 0 kredit)" : ""}`;
  }

  return {
    success: true,
    message,
    data: {
      ...classified,
      cached,
      creditsRemaining,
    },
  };
}
