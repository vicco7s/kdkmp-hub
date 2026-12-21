"use server";

import { headers } from "next/headers";
import { and, desc, eq, like, sql } from "drizzle-orm";
import { db } from "@/db";
import { beneficiaries, commodities, stockBatches } from "@/db/schema";
import { requireKoperasiActionAccess } from "@/lib/auth/guards";
import { isModuleEnabled } from "@/lib/auth/modules";
import type { ActionResult } from "@/lib/format";
import {
  buildFallbackOperationalRecap,
  buildFallbackWaAnnouncement,
  buildOpenAiCompatibleTextBody,
  buildOperationalRecapPrompt,
  buildWaAnnouncementPrompt,
  checkAssistantRateLimit,
  type AiAssistantTextResult,
} from "./assistant-helpers";
import { loadSubsidyWorkspaceData } from "./queries";

const assistantRateMap = new Map<string, { count: number; resetAt: number }>();

async function resolveOrigin(): Promise<string> {
  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") || hdrs.get("host");
  if (host) {
    const proto =
      hdrs.get("x-forwarded-proto") ||
      (host.startsWith("localhost") ? "http" : "https");
    return `${proto}://${host}`;
  }
  return (
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") ||
    "http://localhost:3000"
  );
}

/**
 * Calls the configured OpenAI-compatible cheap text LLM (e.g. Xiaomi MiMo) via
 * `AI_TEXT_PROVIDER`, `AI_TEXT_API_KEY`, and `AI_TEXT_MODEL`.
 * Returns `null` on missing config or failure so callers fall back gracefully.
 */
async function callAiTextProvider(
  systemPrompt: string,
  userPrompt: string,
): Promise<{ text: string; modelLabel: string } | null> {
  const provider = process.env.AI_TEXT_PROVIDER?.trim();
  const apiKey = process.env.AI_TEXT_API_KEY?.trim();
  const model = process.env.AI_TEXT_MODEL?.trim() || "mimo-v2-flash";

  if (!provider || !apiKey) {
    return null;
  }

  try {
    const response = await fetch(
      `${provider.replace(/\/+$/, "")}/chat/completions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(
          buildOpenAiCompatibleTextBody({ model, systemPrompt, userPrompt }),
        ),
        cache: "no-store",
        signal: AbortSignal.timeout(30_000),
      },
    );

    if (!response.ok) {
      return null;
    }

    const payload = (await response.json()) as {
      choices?: { message?: { content?: unknown } }[];
    };
    const content = payload.choices?.[0]?.message?.content;
    const text =
      typeof content === "string"
        ? content.trim()
        : Array.isArray(content)
          ? content
              .map((part) =>
                part && typeof part === "object" && "text" in part
                  ? String(part.text)
                  : "",
              )
              .join("")
              .trim()
          : "";

    if (!text) return null;
    return { text, modelLabel: model };
  } catch {
    return null;
  }
}

/**
 * Generates a ready-to-paste WhatsApp broadcast message about active subsidy stock.
 * Gated by Superadmin's `ai_assistant` switch + `subsidi_warga`. Sends ZERO PII.
 */
export async function generateWaAnnouncementAction(
  formData: FormData,
): Promise<ActionResult<AiAssistantTextResult>> {
  const rawSlug = formData.get("requestedSlug");
  const requestedSlug = typeof rawSlug === "string" ? rawSlug.trim() : "";
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "ai_assistant",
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

  const rate = checkAssistantRateLimit(
    assistantRateMap,
    access.ctx.koperasi.id,
    Date.now(),
  );
  if (!rate.allowed) {
    return {
      success: false,
      message: `Batas sementara AI Asisten tercapai. Silakan coba lagi dalam ${rate.waitMinutes} menit.`,
      data: null,
    };
  }

  const { koperasi } = access.ctx;
  const openBatches = await db
    .select({
      commodityName: commodities.name,
      batchName: stockBatches.batchName,
      remainingStock: stockBatches.remainingStock,
      unit: commodities.unit,
      price: stockBatches.price,
      quotaMode: stockBatches.quotaMode,
    })
    .from(stockBatches)
    .innerJoin(
      commodities,
      and(
        eq(stockBatches.commodityId, commodities.id),
        eq(commodities.koperasiId, koperasi.id),
      ),
    )
    .where(
      and(
        eq(stockBatches.koperasiId, koperasi.id),
        eq(stockBatches.status, "OPEN"),
      ),
    )
    .orderBy(desc(stockBatches.createdAt));

  const origin = await resolveOrigin();
  const ctx = {
    koperasiName: koperasi.name,
    portalUrl: `${origin}/desa/${koperasi.slug}`,
    batches: openBatches,
  };

  const { systemPrompt, userPrompt } = buildWaAnnouncementPrompt(ctx);
  const aiResult = await callAiTextProvider(systemPrompt, userPrompt);

  if (aiResult) {
    return {
      success: true,
      message: "Draft pengumuman WhatsApp berhasil dibuat oleh AI Asisten.",
      data: {
        text: aiResult.text,
        source: "ai",
        modelLabel: aiResult.modelLabel,
      },
    };
  }

  return {
    success: true,
    message:
      "API AI_TEXT_* belum dikonfigurasi/tidak merespons — memakai template otomatis.",
    data: {
      text: buildFallbackWaAnnouncement(ctx),
      source: "template",
      modelLabel: "Template Otomatis",
    },
  };
}

/**
 * Generates an aggregate operational recap for Manager and Pegawai.
 * Gated by Superadmin's `ai_assistant` switch + `subsidi_warga`. Sends ZERO PII.
 */
export async function generateOperationalRecapAction(
  formData: FormData,
): Promise<ActionResult<AiAssistantTextResult>> {
  const rawSlug = formData.get("requestedSlug");
  const requestedSlug = typeof rawSlug === "string" ? rawSlug.trim() : "";
  const access = await requireKoperasiActionAccess({
    requestedSlug,
    requiredModule: "ai_assistant",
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

  const rate = checkAssistantRateLimit(
    assistantRateMap,
    access.ctx.koperasi.id,
    Date.now(),
  );
  if (!rate.allowed) {
    return {
      success: false,
      message: `Batas sementara AI Asisten tercapai. Silakan coba lagi dalam ${rate.waitMinutes} menit.`,
      data: null,
    };
  }

  const { koperasi } = access.ctx;
  const [workspaceData, ktpOnlyRow] = await Promise.all([
    loadSubsidyWorkspaceData(koperasi.id, koperasi.timezone),
    db
      .select({ count: sql<number>`COUNT(*)::integer` })
      .from(beneficiaries)
      .where(
        and(
          eq(beneficiaries.koperasiId, koperasi.id),
          eq(beneficiaries.isActive, true),
          like(beneficiaries.noKk, "00000%"),
        ),
      ),
  ]);

  const units7Days = workspaceData.trend7Days.reduce(
    (sum, day) => sum + day.units,
    0,
  );
  const revenue7Days = workspaceData.trend7Days.reduce(
    (sum, day) => sum + day.revenue,
    0,
  );
  const lowStockBatches = workspaceData.activeBatches
    .filter(
      (b) => b.initialStock > 0 && b.remainingStock / b.initialStock < 0.15,
    )
    .map((b) => ({
      commodityName: b.commodityName,
      remainingStock: b.remainingStock,
      unit: b.unit,
    }));

  const ctx = {
    koperasiName: koperasi.name,
    totalBeneficiaries: workspaceData.stats.totalBeneficiaries,
    totalKk: workspaceData.stats.totalKk,
    ktpOnlyCount: Number(ktpOnlyRow[0]?.count ?? 0),
    distributedToday: workspaceData.stats.distributedToday,
    revenueToday: workspaceData.stats.revenueToday,
    units7Days,
    revenue7Days,
    activeBatchCount: workspaceData.activeBatches.length,
    lowStockBatches,
  };

  const { systemPrompt, userPrompt } = buildOperationalRecapPrompt(ctx);
  const aiResult = await callAiTextProvider(systemPrompt, userPrompt);

  if (aiResult) {
    return {
      success: true,
      message: "Rekap operasional berhasil dibuat oleh AI Asisten.",
      data: {
        text: aiResult.text,
        source: "ai",
        modelLabel: aiResult.modelLabel,
      },
    };
  }

  return {
    success: true,
    message:
      "API AI_TEXT_* belum dikonfigurasi/tidak merespons — memakai template otomatis.",
    data: {
      text: buildFallbackOperationalRecap(ctx),
      source: "template",
      modelLabel: "Template Otomatis",
    },
  };
}
