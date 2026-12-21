"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { adjustAiScanCreditsTx } from "@/db/operations";
import { koperasis } from "@/db/schema";
import {
  DEFAULT_VISION_MODEL,
  VISION_SCAN_CACHE_TTL_MS,
  VISION_SCAN_COOLDOWN_MS,
  checkVisionScanCooldown,
  extractJsonObject,
  isValidBase64ImageDataUrl,
  touchVisionScanCooldown,
} from "@/features/subsidy/vision-helpers";
import { requireKoperasiActionAccess } from "@/lib/auth/guards";
import { isModuleEnabled } from "@/lib/auth/modules";
import type { ActionResult } from "@/lib/format";
import {
  buildDeliveryOrderOpenRouterBody,
  parseScannedDeliveryOrder,
  type ScannedDeliveryOrderResult,
} from "./stb-vision-helpers";

const doScanLastAtByKey = new Map<string, number>();
const doScanParsedCache = new Map<
  string,
  { parsed: Record<string, unknown>; expiresAt: number }
>();

function pruneCache(nowMs: number): void {
  for (const [key, entry] of doScanParsedCache.entries()) {
    if (entry.expiresAt <= nowMs) doScanParsedCache.delete(key);
  }
  while (doScanParsedCache.size >= 100) {
    const oldest = doScanParsedCache.keys().next().value;
    if (oldest === undefined) break;
    doScanParsedCache.delete(oldest);
  }
}

function revalidateCreditPaths(slug: string): void {
  revalidatePath(`/k/${slug}/dokumen`);
  revalidatePath("/superadmin/kredit-ai");
  revalidatePath("/superadmin");
}

/**
 * Extracts Surat Jalan / DO fields into an STB draft using ZDR Vision AI.
 * Atomically deducts 1 AI Scan credit and auto-refunds on failure.
 * Never persists or logs uploaded images.
 */
export async function scanDeliveryOrderForStbAction(
  formData: FormData,
): Promise<ActionResult<ScannedDeliveryOrderResult>> {
  const rawSlug = formData.get("requestedSlug");
  const requestedSlug = typeof rawSlug === "string" ? rawSlug.trim() : "";
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "ai_scan",
  });
  if (!access.ok) {
    return { success: false, message: access.response.message, data: null };
  }

  if (!isModuleEnabled(access.ctx.koperasi.enabledModules, "dokumen")) {
    return {
      success: false,
      message: "Modul Dokumen & Surat belum aktif untuk KDKMP ini.",
      data: null,
    };
  }

  const rawImage = formData.get("base64Image");
  const base64Image = typeof rawImage === "string" ? rawImage : "";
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
  pruneCache(nowMs);
  const imageHash = createHash("sha256")
    .update(`${koperasiId}:stb_do:${base64Image}`)
    .digest("hex");
  const cachedEntry = doScanParsedCache.get(imageHash);

  let parsed: Record<string, unknown>;
  let cached = false;
  let creditsRemaining = access.ctx.koperasi.aiScanCredits;

  if (cachedEntry && cachedEntry.expiresAt > nowMs) {
    parsed = cachedEntry.parsed;
    cached = true;
    const [freshKop] = await db
      .select({ aiScanCredits: koperasis.aiScanCredits })
      .from(koperasis)
      .where(eq(koperasis.id, koperasiId))
      .limit(1);
    if (freshKop) creditsRemaining = freshKop.aiScanCredits;
  } else {
    const cooldownKey = `${koperasiId}:${userId}`;
    const cooldown = checkVisionScanCooldown(
      doScanLastAtByKey,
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

    const deduction = await db.transaction((tx) =>
      adjustAiScanCreditsTx(tx, {
        koperasiId,
        delta: -1,
        entryType: "SCAN_USAGE",
        note: "AI Scan Surat Jalan STB",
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
    touchVisionScanCooldown(doScanLastAtByKey, cooldownKey, nowMs);

    const refundCredit = async (reason: string): Promise<void> => {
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
        if (refund.ok) creditsRemaining = refund.balanceAfter;
      } catch {
        // Never leak internal errors.
      }
      revalidateCreditPaths(slug);
    };

    const requestBody = buildDeliveryOrderOpenRouterBody({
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
        await refundCredit(
          `Refund otomatis: HTTP ${response.status} pada Scan Surat Jalan STB`,
        );
        return {
          success: false,
          message: `Vision AI menolak permintaan (HTTP ${response.status}). Kredit Anda telah dikembalikan.`,
          data: null,
        };
      }

      const payload = (await response.json()) as {
        choices?: { message?: { content?: unknown } }[];
      };
      content = payload.choices?.[0]?.message?.content;
    } catch {
      await refundCredit("Refund otomatis: koneksi/timeout Scan Surat Jalan STB");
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
      if (!json || typeof json !== "object") throw new Error("Bukan objek.");
      parsed = json as Record<string, unknown>;
    } catch {
      await refundCredit("Refund otomatis: JSON Scan Surat Jalan STB tidak valid");
      return {
        success: false,
        message:
          "Hasil pembacaan Surat Jalan tidak dapat diproses. Kredit Anda telah dikembalikan, silakan foto ulang.",
        data: null,
      };
    }

    const draftCheck = parseScannedDeliveryOrder(parsed);
    if (!draftCheck.noDo && !draftCheck.senderName && draftCheck.items.length === 0) {
      await refundCredit("Refund otomatis: Surat Jalan tidak terbaca");
      return {
        success: false,
        message:
          "Data Surat Jalan tidak terbaca. Kredit Anda telah dikembalikan, pastikan foto jelas dan terang.",
        data: null,
      };
    }

    doScanParsedCache.set(imageHash, {
      parsed,
      expiresAt: Date.now() + VISION_SCAN_CACHE_TTL_MS,
    });
    revalidateCreditPaths(slug);
  }

  const draft = parseScannedDeliveryOrder(parsed);
  return {
    success: true,
    message: cached
      ? `Surat Jalan terbaca (${draft.items.length} barang) dari cache (0 kredit).`
      : `Surat Jalan berhasil dipindai (${draft.items.length} barang ditemukan).`,
    data: {
      ...draft,
      cached,
      creditsRemaining,
    },
  };
}
