import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildFallbackOperationalRecap,
  buildFallbackWaAnnouncement,
  buildOpenAiCompatibleTextBody,
  buildOperationalRecapPrompt,
  buildWaAnnouncementPrompt,
  checkAssistantRateLimit,
} from "./assistant-helpers.ts";

describe("assistant-helpers", () => {
  it("builds OpenAI-compatible payload cleanly", () => {
    const body = buildOpenAiCompatibleTextBody({
      model: "mimo-v2-flash",
      systemPrompt: "sys",
      userPrompt: "usr",
    });
    assert.equal(body.model, "mimo-v2-flash");
    assert.equal(body.max_tokens, 700);
    assert.equal(body.messages.length, 2);
  });

  it("builds WA announcement prompt and fallback without PII", () => {
    const ctx = {
      koperasiName: "KDKMP Suato Baru",
      portalUrl: "https://kdkmp.id/desa/kdkmp-suato-baru",
      batches: [
        {
          commodityName: "Gas LPG 3 Kg",
          batchName: "LPG Minggu 3",
          remainingStock: 42,
          unit: "Tabung",
          price: 18500,
          quotaMode: "per_kk" as const,
        },
      ],
    };
    const prompt = buildWaAnnouncementPrompt(ctx);
    assert.ok(prompt.userPrompt.includes("Gas LPG 3 Kg"));
    assert.ok(prompt.userPrompt.includes(ctx.portalUrl));
    const fallback = buildFallbackWaAnnouncement(ctx);
    assert.ok(fallback.includes("Rp 18.500"));
    assert.ok(fallback.includes(ctx.portalUrl));
  });

  it("builds operational recap prompt and fallback cleanly", () => {
    const ctx = {
      koperasiName: "KDKMP Suato Baru",
      totalBeneficiaries: 120,
      totalKk: 80,
      ktpOnlyCount: 15,
      distributedToday: 12,
      revenueToday: 222000,
      units7Days: 65,
      revenue7Days: 1202500,
      activeBatchCount: 2,
      lowStockBatches: [
        { commodityName: "Gas LPG 3 Kg", remainingStock: 5, unit: "Tabung" },
      ],
    };
    const prompt = buildOperationalRecapPrompt(ctx);
    assert.ok(prompt.userPrompt.includes("KTP Saja"));
    const fallback = buildFallbackOperationalRecap(ctx);
    assert.ok(fallback.includes("12 unit"));
    assert.ok(fallback.includes("Gas LPG 3 Kg"));
  });

  it("enforces per-KDKMP rate limit cleanly", () => {
    const map = new Map<string, { count: number; resetAt: number }>();
    assert.equal(checkAssistantRateLimit(map, "k1", 1000, 2, 60_000).allowed, true);
    assert.equal(checkAssistantRateLimit(map, "k1", 2000, 2, 60_000).allowed, true);
    assert.equal(checkAssistantRateLimit(map, "k1", 3000, 2, 60_000).allowed, false);
    assert.equal(checkAssistantRateLimit(map, "k1", 62_000, 2, 60_000).allowed, true);
  });
});
