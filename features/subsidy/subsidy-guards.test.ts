import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateMapAndKkGate } from "./helpers.ts";

describe("evaluateMapAndKkGate", () => {
  it("blocks when requireOfficialKk is true and beneficiary lacks valid 16-digit KK", () => {
    const result = evaluateMapAndKkGate({
      requireOfficialKk: true,
      hasValidKk: false,
      enableMapCompanion: false,
      isRegisteredMap: false,
    });

    assert.deepEqual(result, {
      ok: false,
      message:
        "Komoditas ini wajib Nomor KK resmi 16 digit. Lengkapi Kartu Keluarga (KK) warga terlebih dahulu.",
    });
  });

  it("blocks first-time MAP Mode 1 when beneficiary is not registered in MAP and not confirmed", () => {
    const unconfirmed = evaluateMapAndKkGate({
      requireOfficialKk: true,
      hasValidKk: true,
      enableMapCompanion: true,
      isRegisteredMap: false,
      mapConfirmed: false,
    });
    assert.equal(unconfirmed.ok, false);
    if (!unconfirmed.ok) {
      assert.match(unconfirmed.message, /MAP Pertamina/i);
    }

    const pendingAttempt = evaluateMapAndKkGate({
      requireOfficialKk: true,
      hasValidKk: true,
      enableMapCompanion: true,
      isRegisteredMap: false,
      mapAction: "PENDING",
      mapConfirmed: false,
    });
    assert.equal(pendingAttempt.ok, false);
    if (!pendingAttempt.ok) {
      assert.match(pendingAttempt.message, /MAP Pertamina/i);
    }

    const undefinedConfirm = evaluateMapAndKkGate({
      requireOfficialKk: true,
      hasValidKk: true,
      enableMapCompanion: true,
      isRegisteredMap: false,
    });
    assert.equal(undefinedConfirm.ok, false);
  });

  it("forces SYNCED and marks beneficiary registered for MAP Mode 1 once confirmed", () => {
    const confirmed = evaluateMapAndKkGate({
      requireOfficialKk: true,
      hasValidKk: true,
      enableMapCompanion: true,
      isRegisteredMap: false,
      mapConfirmed: true,
    });
    assert.deepEqual(confirmed, {
      ok: true,
      mapSyncStatus: "SYNCED",
      shouldMarkRegisteredMap: true,
    });

    const confirmedWithPendingOverride = evaluateMapAndKkGate({
      requireOfficialKk: true,
      hasValidKk: true,
      enableMapCompanion: true,
      isRegisteredMap: false,
      mapAction: "PENDING",
      mapConfirmed: true,
    });
    assert.deepEqual(confirmedWithPendingOverride, {
      ok: true,
      mapSyncStatus: "SYNCED",
      shouldMarkRegisteredMap: true,
    });
  });

  it("allows PENDING or SYNCED without re-marking when beneficiary is already registered in MAP", () => {
    assert.deepEqual(
      evaluateMapAndKkGate({
        requireOfficialKk: true,
        hasValidKk: true,
        enableMapCompanion: true,
        isRegisteredMap: true,
        mapAction: "PENDING",
      }),
      {
        ok: true,
        mapSyncStatus: "PENDING",
        shouldMarkRegisteredMap: false,
      },
    );

    assert.deepEqual(
      evaluateMapAndKkGate({
        requireOfficialKk: true,
        hasValidKk: true,
        enableMapCompanion: true,
        isRegisteredMap: true,
        mapAction: "SYNCED",
      }),
      {
        ok: true,
        mapSyncStatus: "SYNCED",
        shouldMarkRegisteredMap: false,
      },
    );

    assert.deepEqual(
      evaluateMapAndKkGate({
        requireOfficialKk: true,
        hasValidKk: true,
        enableMapCompanion: true,
        isRegisteredMap: true,
      }),
      {
        ok: true,
        mapSyncStatus: "SYNCED",
        shouldMarkRegisteredMap: false,
      },
    );
  });

  it("returns NOT_REQUIRED when MAP companion is disabled", () => {
    assert.deepEqual(
      evaluateMapAndKkGate({
        requireOfficialKk: false,
        hasValidKk: false,
        enableMapCompanion: false,
        isRegisteredMap: false,
        mapConfirmed: false,
      }),
      {
        ok: true,
        mapSyncStatus: "NOT_REQUIRED",
        shouldMarkRegisteredMap: false,
      },
    );
  });
});
