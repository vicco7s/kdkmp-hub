import {
  DEFAULT_VISION_MODEL,
  VISION_KK_FALLBACK_MODELS,
} from "../../subsidy/vision-helpers.ts";
import type { StbItemJson } from "../../../db/schema.ts";

export type ScannedDeliveryOrderResult = {
  noDo: string;
  noPo: string;
  receivedDate: string;
  senderName: string;
  senderAddress: string;
  items: StbItemJson[];
  cached: boolean;
  creditsRemaining: number;
};

export const DELIVERY_ORDER_PROMPT = `Ekstrak data dari foto Surat Jalan / Delivery Order (DO) / Faktur Pengiriman Indonesia.
Output HANYA JSON valid dengan format berikut:
{
  "no_do": "nomor DO / surat jalan (kosongkan jika tidak ada)",
  "no_po": "nomor PO (kosongkan jika tidak ada)",
  "received_date": "YYYY-MM-DD (kosongkan jika tidak terbaca)",
  "sender_name": "nama pengirim / perusahaan / PT",
  "sender_address": "alamat pengirim (kosongkan jika tidak ada)",
  "items": [
    {
      "item_name": "nama barang",
      "specification": "spesifikasi / kemasan / merk (kosongkan jika tidak ada)",
      "quantity": 10,
      "unit": "Sak / Dus / Kg / Liter / Unit",
      "condition": "Baik",
      "notes": "catatan tambahan (kosongkan jika tidak ada)"
    }
  ]
}`;

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function normalizeQuantity(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return Math.min(999_999, Math.round(value * 100) / 100);
  }
  if (typeof value === "string") {
    const cleaned = value.trim().replace(",", ".");
    const parsed = Number.parseFloat(cleaned);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.min(999_999, Math.round(parsed * 100) / 100);
    }
  }
  return 1;
}

/** Builds an OpenRouter ZDR request payload optimized for Surat Jalan / DO tables. */
export function buildDeliveryOrderOpenRouterBody(input: {
  base64Image: string;
  configuredModel?: string;
  configuredKkModel?: string;
}) {
  const primary =
    input.configuredKkModel?.trim() ||
    input.configuredModel?.trim() ||
    DEFAULT_VISION_MODEL;
  const models = [...new Set([primary, ...VISION_KK_FALLBACK_MODELS])];

  return {
    model: primary,
    models,
    temperature: 0,
    max_tokens: 1800,
    provider: { data_collection: "deny" as const, zdr: true as const },
    messages: [
      {
        role: "user" as const,
        content: [
          { type: "text" as const, text: DELIVERY_ORDER_PROMPT },
          {
            type: "image_url" as const,
            image_url: {
              url: input.base64Image,
              detail: "high" as const,
            },
          },
        ],
      },
    ],
  };
}

/** Sanitizes parsed Vision JSON into a safe STB delivery-order draft (max 40 items). */
export function parseScannedDeliveryOrder(raw: Record<string, unknown>): Omit<
  ScannedDeliveryOrderResult,
  "cached" | "creditsRemaining"
> {
  const rawDate = cleanText(raw.received_date, 20);
  const receivedDate = ISO_DATE_REGEX.test(rawDate) ? rawDate : "";

  const rawItems = Array.isArray(raw.items) ? raw.items.slice(0, 40) : [];
  const items: StbItemJson[] = rawItems
    .map((entry) => {
      const obj = (entry && typeof entry === "object" ? entry : {}) as Record<
        string,
        unknown
      >;
      return {
        itemName: cleanText(obj.item_name, 140),
        specification: cleanText(obj.specification, 140),
        quantity: normalizeQuantity(obj.quantity),
        unit: cleanText(obj.unit, 40) || "Unit",
        condition: cleanText(obj.condition, 60) || "Baik",
        notes: cleanText(obj.notes, 180),
      };
    })
    .filter((item) => item.itemName.length > 0);

  return {
    noDo: cleanText(raw.no_do, 80),
    noPo: cleanText(raw.no_po, 80),
    receivedDate,
    senderName: cleanText(raw.sender_name, 140),
    senderAddress: cleanText(raw.sender_address, 260),
    items,
  };
}
