import { formatRupiah } from "./helpers.ts";

export type AiAssistantTextResult = {
  text: string;
  source: "ai" | "template";
  modelLabel: string;
};

export type WaAnnouncementBatch = {
  commodityName: string;
  batchName: string;
  remainingStock: number;
  unit: string;
  price: number;
  quotaMode: "per_kk" | "per_ktp";
};

export type WaAnnouncementContext = {
  koperasiName: string;
  portalUrl: string;
  batches: readonly WaAnnouncementBatch[];
};

export type OperationalRecapContext = {
  koperasiName: string;
  totalBeneficiaries: number;
  totalKk: number;
  ktpOnlyCount: number;
  distributedToday: number;
  revenueToday: number;
  units7Days: number;
  revenue7Days: number;
  activeBatchCount: number;
  lowStockBatches: readonly { commodityName: string; remainingStock: number; unit: string }[];
};

export const ASSISTANT_RATE_WINDOW_MS = 10 * 60_000;
export const ASSISTANT_RATE_MAX_REQUESTS = 10;

/**
 * Checks per-KDKMP rate limit for AI text generation (default 10 requests per 10 minutes).
 */
export function checkAssistantRateLimit(
  bucketMap: Map<string, { count: number; resetAt: number }>,
  koperasiId: string,
  nowMs: number,
  maxRequests = ASSISTANT_RATE_MAX_REQUESTS,
  windowMs = ASSISTANT_RATE_WINDOW_MS,
): { allowed: boolean; waitMinutes: number } {
  if (bucketMap.size > 500) {
    for (const [key, entry] of bucketMap.entries()) {
      if (entry.resetAt <= nowMs) bucketMap.delete(key);
    }
  }
  const current = bucketMap.get(koperasiId);
  if (!current || current.resetAt <= nowMs) {
    bucketMap.set(koperasiId, { count: 1, resetAt: nowMs + windowMs });
    return { allowed: true, waitMinutes: 0 };
  }
  if (current.count >= maxRequests) {
    return {
      allowed: false,
      waitMinutes: Math.max(1, Math.ceil((current.resetAt - nowMs) / 60_000)),
    };
  }
  current.count += 1;
  return { allowed: true, waitMinutes: 0 };
}

/** Builds an OpenAI-compatible chat-completions request body (e.g. Xiaomi MiMo). */
export function buildOpenAiCompatibleTextBody(input: {
  model: string;
  systemPrompt: string;
  userPrompt: string;
}) {
  return {
    model: input.model,
    temperature: 0.4,
    max_tokens: 700,
    messages: [
      { role: "system" as const, content: input.systemPrompt },
      { role: "user" as const, content: input.userPrompt },
    ],
  };
}

/** Builds prompt for WhatsApp broadcast announcement (ZERO PII). */
export function buildWaAnnouncementPrompt(ctx: WaAnnouncementContext): {
  systemPrompt: string;
  userPrompt: string;
} {
  const stockLines =
    ctx.batches.length === 0
      ? "Saat ini belum ada batch stok aktif."
      : ctx.batches
          .map(
            (b) =>
              `- ${b.commodityName} (${b.batchName}): sisa ${b.remainingStock} ${b.unit}, harga ${formatRupiah(b.price)}/${b.unit}, aturan ${b.quotaMode === "per_kk" ? "1 KK = 1 Kuota" : "Per KTP"}`,
          )
          .join("\n");

  return {
    systemPrompt:
      "Kamu adalah asisten operasional koperasi desa Indonesia. Buat pesan pengumuman grup WhatsApp yang sopan, ramah, singkat, rapi dengan format tebal *...*, tanpa mengarang tanggal/jam yang tidak diberikan. Jangan meminta warga mengirim NIK lewat grup WA.",
    userPrompt: `Buat pesan pengumuman WhatsApp untuk ${ctx.koperasiName}.\n\nStok subsidi aktif:\n${stockLines}\n\nTautan cek stok & kuota mandiri:\n${ctx.portalUrl}`,
  };
}

/** Deterministic local fallback template for WhatsApp broadcast when AI_TEXT_* is unavailable. */
export function buildFallbackWaAnnouncement(ctx: WaAnnouncementContext): string {
  if (ctx.batches.length === 0) {
    return [
      `*Info ${ctx.koperasiName}*`,
      "",
      "Saat ini belum ada stok subsidi yang sedang dibuka. Pengumuman pembukaan berikutnya akan kami sampaikan di grup ini.",
      "",
      `Cek info terbaru di: ${ctx.portalUrl}`,
    ].join("\n");
  }

  const lines = ctx.batches.map(
    (b) =>
      `• *${b.commodityName}* (${b.batchName})\n  Sisa: ${b.remainingStock} ${b.unit} | Harga: ${formatRupiah(b.price)}/${b.unit}\n  Aturan: ${b.quotaMode === "per_kk" ? "1 KK = 1 Kuota" : "Bebas per KTP"}`,
  );

  return [
    `*INFO STOK SUBSIDI — ${ctx.koperasiName.toUpperCase()}*`,
    "",
    "Assalamu'alaikum / Salam sejahtera Bapak/Ibu warga,",
    "Berikut ketersediaan stok subsidi yang sedang dibuka saat ini:",
    "",
    ...lines,
    "",
    "Cek sisa kuota mandiri lewat tautan berikut (jangan kirim NIK di grup):",
    ctx.portalUrl,
    "",
    "Harap membawa KTP/KK saat pengambilan. Terima kasih.",
  ].join("\n");
}

/** Builds prompt for aggregate operational recap (ZERO PII). */
export function buildOperationalRecapPrompt(ctx: OperationalRecapContext): {
  systemPrompt: string;
  userPrompt: string;
} {
  const lowLines =
    ctx.lowStockBatches.length === 0
      ? "Tidak ada batch stok kritis."
      : ctx.lowStockBatches
          .map((b) => `- ${b.commodityName}: sisa ${b.remainingStock} ${b.unit}`)
          .join("\n");

  return {
    systemPrompt:
      "Kamu adalah asisten operasional koperasi desa. Ringkas kondisi harian & 7 hari terakhir secara singkat, jelas, dan profesional dalam Bahasa Indonesia untuk dibaca Manager dan pegawai. Jangan menambah angka yang tidak diberikan.",
    userPrompt: [
      `Koperasi: ${ctx.koperasiName}`,
      `Total warga aktif: ${ctx.totalBeneficiaries}`,
      `Total KK resmi: ${ctx.totalKk}`,
      `Warga KTP Saja (belum ada KK): ${ctx.ktpOnlyCount}`,
      `Batch aktif: ${ctx.activeBatchCount}`,
      `Penyaluran hari ini: ${ctx.distributedToday} unit (${formatRupiah(ctx.revenueToday)})`,
      `Penyaluran 7 hari terakhir: ${ctx.units7Days} unit (${formatRupiah(ctx.revenue7Days)})`,
      `Stok menipis (<15%):\n${lowLines}`,
    ].join("\n"),
  };
}

/** Deterministic local fallback template for operational recap. */
export function buildFallbackOperationalRecap(
  ctx: OperationalRecapContext,
): string {
  const lowText =
    ctx.lowStockBatches.length === 0
      ? "Semua stok batch aktif masih aman."
      : ctx.lowStockBatches
          .map((b) => `• ${b.commodityName}: sisa ${b.remainingStock} ${b.unit}`)
          .join("\n");

  return [
    `*Rekap Operasional — ${ctx.koperasiName}*`,
    "",
    `• Hari ini: *${ctx.distributedToday} unit* (${formatRupiah(ctx.revenueToday)})`,
    `• 7 hari terakhir: *${ctx.units7Days} unit* (${formatRupiah(ctx.revenue7Days)})`,
    `• Warga aktif: ${ctx.totalBeneficiaries} (KK Resmi: ${ctx.totalKk}, KTP Saja: ${ctx.ktpOnlyCount})`,
    `• Batch aktif: ${ctx.activeBatchCount}`,
    "",
    "*Catatan Stok:*",
    lowText,
  ].join("\n");
}
