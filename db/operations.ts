import { and, eq, sql } from "drizzle-orm";
import { validateCreditAdjustmentSign } from "../features/subsidy/vision-helpers.ts";
import type { CreditEntryType } from "../lib/auth/modules.ts";
import type { db } from "./index.ts";
import { aiCreditLedger, koperasis, stbSequences } from "./schema.ts";

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Atomically reserves the next daily STB sequence number for a KDKMP inside an active transaction.
 */
export async function nextStbNumberTx(
  tx: DbTransaction,
  koperasiId: string,
  receivedDateIso: string,
): Promise<string> {
  const match = ISO_DATE_REGEX.exec(receivedDateIso.trim());
  if (!match) {
    throw new Error(
      "Format tanggal penerimaan STB harus YYYY-MM-DD untuk penomoran otomatis.",
    );
  }

  const dateKey = `${match[1]}${match[2]}${match[3]}`;

  const [row] = await tx
    .insert(stbSequences)
    .values({
      koperasiId,
      dateKey,
      lastSeq: 1,
    })
    .onConflictDoUpdate({
      target: [stbSequences.koperasiId, stbSequences.dateKey],
      set: {
        lastSeq: sql`${stbSequences.lastSeq} + 1`,
      },
    })
    .returning({ lastSeq: stbSequences.lastSeq });

  if (!row) {
    throw new Error("Gagal membuat nomor urut STB baru.");
  }

  return `STB-${dateKey}-${String(row.lastSeq).padStart(4, "0")}`;
}

/**
 * Atomically adjusts a KDKMP's AI Scan credit balance and appends an immutable ledger entry.
 */
export async function adjustAiScanCreditsTx(
  tx: DbTransaction,
  input: {
    koperasiId: string;
    delta: number;
    entryType: CreditEntryType;
    note: string;
    actorUserId: string | null;
    actorEmail: string;
  },
): Promise<
  | { ok: true; balanceAfter: number; ledgerId: string }
  | { ok: false; message: string }
> {
  const signCheck = validateCreditAdjustmentSign(input.entryType, input.delta);
  if (!signCheck.ok) {
    return signCheck;
  }

  const trimmedNote = input.note.trim();
  if (trimmedNote.length === 0) {
    return {
      ok: false,
      message: "Catatan transaksi kredit wajib diisi.",
    };
  }

  const [updated] = await tx
    .update(koperasis)
    .set({
      aiScanCredits: sql`${koperasis.aiScanCredits} + ${input.delta}::integer`,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(koperasis.id, input.koperasiId),
        sql`${koperasis.aiScanCredits} + ${input.delta}::integer >= 0`,
      ),
    )
    .returning({ aiScanCredits: koperasis.aiScanCredits });

  if (!updated) {
    const [existing] = await tx
      .select({ id: koperasis.id })
      .from(koperasis)
      .where(eq(koperasis.id, input.koperasiId))
      .limit(1);

    if (!existing) {
      return {
        ok: false,
        message: "KDKMP tidak ditemukan.",
      };
    }

    return {
      ok: false,
      message: "Saldo kredit AI Scan tidak mencukupi untuk penyesuaian ini.",
    };
  }

  const [ledger] = await tx
    .insert(aiCreditLedger)
    .values({
      koperasiId: input.koperasiId,
      delta: input.delta,
      balanceAfter: updated.aiScanCredits,
      entryType: input.entryType,
      note: trimmedNote,
      actorUserId: input.actorUserId,
      actorEmail: input.actorEmail.trim().toLowerCase(),
    })
    .returning({ id: aiCreditLedger.id });

  if (!ledger) {
    throw new Error("Gagal mencatat riwayat kredit AI Scan.");
  }

  return {
    ok: true,
    balanceAfter: updated.aiScanCredits,
    ledgerId: ledger.id,
  };
}
