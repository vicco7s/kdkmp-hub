import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calculateCollectorSaleTotal,
  calculateDepositPoints,
  evaluateRedeemEligibility,
  formatLiters,
  formatPoints,
  parseLitersInput,
} from "./helpers.ts";

describe("parseLitersInput", () => {
  it("parses integer, dot decimal, and Indonesian comma decimal strings", () => {
    assert.deepEqual(parseLitersInput("2"), { ok: true, value: 2 });
    assert.deepEqual(parseLitersInput("1,5"), { ok: true, value: 1.5 });
    assert.deepEqual(parseLitersInput("0.75"), { ok: true, value: 0.75 });
    assert.deepEqual(parseLitersInput("1,236"), { ok: true, value: 1.24 });
  });

  it("rejects empty, zero, negative, non-numeric, and over-max values", () => {
    assert.equal(parseLitersInput("").ok, false);
    assert.equal(parseLitersInput("0").ok, false);
    assert.equal(parseLitersInput("-1").ok, false);
    assert.equal(parseLitersInput("abc").ok, false);
    assert.equal(parseLitersInput("51", 50).ok, false);
  });
});

describe("calculateDepositPoints & calculateCollectorSaleTotal", () => {
  it("floors deposit points cleanly", () => {
    assert.equal(calculateDepositPoints(1.5, 2500), 3750);
    assert.equal(calculateDepositPoints(0.33, 1000), 330);
    assert.equal(calculateDepositPoints(0, 2500), 0);
  });

  it("rounds collector sale total cleanly", () => {
    assert.equal(calculateCollectorSaleTotal(12.5, 6000), 75000);
    assert.equal(calculateCollectorSaleTotal(-1, 6000), 0);
  });
});

describe("evaluateRedeemEligibility", () => {
  it("approves eligible redemptions and explains every rejection case", () => {
    assert.deepEqual(
      evaluateRedeemEligibility({
        balance: 25000,
        minRedeemPoints: 20000,
        pointsCost: 10000,
        quantity: 2,
        stock: 5,
        isActive: true,
      }),
      { eligible: true, pointsNeeded: 20000, reason: null },
    );

    assert.equal(
      evaluateRedeemEligibility({
        balance: 25000,
        minRedeemPoints: 20000,
        pointsCost: 10000,
        quantity: 1,
        stock: 5,
        isActive: false,
      }).eligible,
      false,
    );

    assert.equal(
      evaluateRedeemEligibility({
        balance: 25000,
        minRedeemPoints: 20000,
        pointsCost: 10000,
        quantity: 3,
        stock: 2,
        isActive: true,
      }).eligible,
      false,
    );

    assert.equal(
      evaluateRedeemEligibility({
        balance: 15000,
        minRedeemPoints: 20000,
        pointsCost: 10000,
        quantity: 1,
        stock: 5,
        isActive: true,
      }).eligible,
      false,
    );

    assert.equal(
      evaluateRedeemEligibility({
        balance: 25000,
        minRedeemPoints: 20000,
        pointsCost: 15000,
        quantity: 2,
        stock: 5,
        isActive: true,
      }).eligible,
      false,
    );
  });
});

describe("formatLiters & formatPoints", () => {
  it("formats liters and points in Indonesian style", () => {
    assert.equal(formatLiters(2), "2 L");
    assert.equal(formatLiters(1.5), "1,5 L");
    assert.equal(formatLiters(1.25), "1,25 L");
    assert.equal(formatPoints(25000), "25.000 poin");
  });
});
