import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildDeliveryOrderOpenRouterBody,
  parseScannedDeliveryOrder,
} from "./stb-vision-helpers.ts";

describe("buildDeliveryOrderOpenRouterBody", () => {
  it("always sets strict Zero Data Retention provider flags and high detail", () => {
    const body = buildDeliveryOrderOpenRouterBody({
      base64Image: "data:image/jpeg;base64,AAAA",
      configuredModel: "qwen/qwen3-vl-30b-a3b-instruct",
    });
    assert.deepEqual(body.provider, { data_collection: "deny", zdr: true });
    assert.equal(body.max_tokens, 1800);
    assert.equal(body.messages[0]?.content[1]?.image_url?.detail, "high");
  });
});

describe("parseScannedDeliveryOrder", () => {
  it("normalizes valid delivery order data and filters blank items", () => {
    const result = parseScannedDeliveryOrder({
      no_do: "  DO-123  ",
      no_po: "PO-456",
      received_date: "2026-12-21",
      sender_name: "PT Agrinas Pangan Nusantara",
      sender_address: "Jakarta",
      items: [
        {
          item_name: "Pupuk Urea",
          specification: "50 Kg",
          quantity: "12,5",
          unit: "Sak",
          condition: "",
          notes: "Segel utuh",
        },
        {
          item_name: "   ",
          quantity: 5,
        },
      ],
    });

    assert.equal(result.noDo, "DO-123");
    assert.equal(result.noPo, "PO-456");
    assert.equal(result.receivedDate, "2026-12-21");
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0]?.quantity, 12.5);
    assert.equal(result.items[0]?.condition, "Baik");
  });

  it("rejects invalid dates and falls back quantity/unit safely", () => {
    const result = parseScannedDeliveryOrder({
      received_date: "21/12/2026",
      items: [{ item_name: "Beras SPHP", quantity: -3, unit: "" }],
    });
    assert.equal(result.receivedDate, "");
    assert.equal(result.items[0]?.quantity, 1);
    assert.equal(result.items[0]?.unit, "Unit");
  });
});
