import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateCrossKoperasiActiveConflict,
  evaluateDuplicateKkConflict,
  evaluateMapAndKkGate,
} from "./helpers.ts";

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

describe("evaluateDuplicateKkConflict", () => {
  it("allows editing own row with the same official 16-digit no_kk", () => {
    const result = evaluateDuplicateKkConflict({
      incomingNoKk: "3201010101010001",
      existingMembers: [{ id: "b1", fullName: "BUDI" }],
      selfId: "b1",
      confirmJoinExistingKk: false,
    });

    assert.deepEqual(result, { ok: true });
  });

  it("allows unchanged shared official 16-digit no_kk even when other family members exist", () => {
    const result = evaluateDuplicateKkConflict({
      incomingNoKk: "3201010101010001",
      existingMembers: [
        { id: "b1", fullName: "BUDI" },
        { id: "b2", fullName: "SITI" },
      ],
      selfId: "b1",
      selfNoKk: "3201010101010001",
      confirmJoinExistingKk: false,
    });

    assert.deepEqual(result, { ok: true });
  });

  it("blocks changing from one official KK to a different family's official KK without confirmation", () => {
    const result = evaluateDuplicateKkConflict({
      incomingNoKk: "3201010101010002",
      existingMembers: [{ id: "b2", fullName: "SITI" }],
      selfId: "b1",
      selfNoKk: "3201010101010001",
      confirmJoinExistingKk: false,
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.code, "DUPLICATE_KK_CONFIRM_REQUIRED");
      assert.deepEqual(result.existingMembers, ["SITI"]);
      assert.match(result.message, /SITI/);
    }
  });

  it("blocks moving to another family's official 16-digit no_kk without confirmation", () => {
    const result = evaluateDuplicateKkConflict({
      incomingNoKk: "3201010101010002",
      existingMembers: [{ id: "b2", fullName: "SITI" }],
      selfId: "b1",
      confirmJoinExistingKk: false,
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.code, "DUPLICATE_KK_CONFIRM_REQUIRED");
      assert.deepEqual(result.existingMembers, ["SITI"]);
      assert.match(result.message, /SITI/);
    }
  });

  it("allows moving to another family's official 16-digit no_kk when confirmJoinExistingKk is true", () => {
    const result = evaluateDuplicateKkConflict({
      incomingNoKk: "3201010101010002",
      existingMembers: [{ id: "b2", fullName: "SITI" }],
      selfId: "b1",
      confirmJoinExistingKk: true,
    });

    assert.deepEqual(result, { ok: true });
  });

  it("allows placeholder 00000* and non-official KK numbers without false warning", () => {
    assert.deepEqual(
      evaluateDuplicateKkConflict({
        incomingNoKk: "0000012345678901",
        existingMembers: [{ id: "b2", fullName: "SITI" }],
        selfId: "b1",
        confirmJoinExistingKk: false,
      }),
      { ok: true },
    );

    assert.deepEqual(
      evaluateDuplicateKkConflict({
        incomingNoKk: "TEMP-12345",
        existingMembers: [{ id: "b2", fullName: "SITI" }],
        confirmJoinExistingKk: false,
      }),
      { ok: true },
    );

    assert.deepEqual(
      evaluateDuplicateKkConflict({
        incomingNoKk: "",
        existingMembers: [{ id: "b2", fullName: "SITI" }],
        confirmJoinExistingKk: false,
      }),
      { ok: true },
    );
  });
});

describe("evaluateCrossKoperasiActiveConflict", () => {
  it("blocks active NIK registered in another KDKMP with neutral message", () => {
    const result = evaluateCrossKoperasiActiveConflict({
      incomingNik: "6305041234567890",
      incomingNoKk: "6305049999888877",
      crossKoperasiActiveMatches: [
        { nik: "6305041234567890", noKk: "6305041111222233" },
      ],
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.reason, "nik");
      assert.match(result.message, /KDKMP lain/i);
    }
  });

  it("blocks active official 16-digit No. KK registered in another KDKMP", () => {
    const result = evaluateCrossKoperasiActiveConflict({
      incomingNik: "6305041234567891",
      incomingNoKk: "6305049999888877",
      crossKoperasiActiveMatches: [
        { nik: "6305040000000001", noKk: "6305049999888877" },
      ],
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.reason, "no_kk");
      assert.match(result.message, /Nomor KK/i);
    }
  });

  it("ignores placeholder 00000* KK and allows when no active cross-KDKMP match exists", () => {
    assert.deepEqual(
      evaluateCrossKoperasiActiveConflict({
        incomingNik: "6305041234567891",
        incomingNoKk: "000001234567891",
        crossKoperasiActiveMatches: [
          { nik: "6305040000000001", noKk: "000001234567891" },
        ],
      }),
      { ok: true },
    );

    assert.deepEqual(
      evaluateCrossKoperasiActiveConflict({
        incomingNik: "6305041234567891",
        incomingNoKk: "6305049999888877",
        crossKoperasiActiveMatches: [],
      }),
      { ok: true },
    );
  });
});
