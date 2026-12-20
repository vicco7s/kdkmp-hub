export const MAX_DEPOSIT_LITERS = 50;
export const MAX_COLLECTOR_SALE_LITERS = 10_000;

/**
 * Parses a decimal liter string (supports Indonesian comma `,` or dot `.`),
 * rounded to 2 decimal places.
 */
export function parseLitersInput(
  raw: string,
  maxLiters = MAX_DEPOSIT_LITERS,
): { ok: true; value: number } | { ok: false; message: string } {
  const cleaned = String(raw ?? "")
    .trim()
    .replace(",", ".");

  if (!cleaned || !/^\d+(\.\d+)?$/.test(cleaned)) {
    return {
      ok: false,
      message: "Masukkan jumlah liter yang valid (contoh: 1 atau 1,5).",
    };
  }

  const parsed = Number.parseFloat(cleaned);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return {
      ok: false,
      message: "Jumlah liter harus lebih dari 0.",
    };
  }

  const rounded = Math.round(parsed * 100) / 100;
  if (rounded <= 0) {
    return {
      ok: false,
      message: "Jumlah liter minimal adalah 0,01 liter.",
    };
  }

  if (rounded > maxLiters) {
    return {
      ok: false,
      message: `Jumlah liter maksimal per pencatatan adalah ${maxLiters.toLocaleString("id-ID")} liter.`,
    };
  }

  return { ok: true, value: rounded };
}

/** Calculates deposit points floored to integer. */
export function calculateDepositPoints(
  liters: number,
  pointsPerLiter: number,
): number {
  if (
    !Number.isFinite(liters) ||
    liters <= 0 ||
    !Number.isFinite(pointsPerLiter) ||
    pointsPerLiter <= 0
  ) {
    return 0;
  }
  const roundedLiters = Math.round(liters * 100) / 100;
  return Math.max(0, Math.floor(roundedLiters * pointsPerLiter));
}

/** Evaluates whether a citizen can redeem a given reward item & quantity. */
export function evaluateRedeemEligibility(params: {
  balance: number;
  minRedeemPoints: number;
  pointsCost: number;
  quantity: number;
  stock: number;
  isActive: boolean;
}): {
  eligible: boolean;
  pointsNeeded: number;
  reason: string | null;
} {
  const qty = Math.max(1, Math.floor(params.quantity || 1));
  const pointsNeeded = Math.max(0, params.pointsCost * qty);

  if (!params.isActive) {
    return {
      eligible: false,
      pointsNeeded,
      reason: "Barang penukaran sedang tidak aktif.",
    };
  }

  if (params.stock < qty) {
    return {
      eligible: false,
      pointsNeeded,
      reason:
        params.stock <= 0
          ? "Stok barang habis."
          : `Stok tersisa ${params.stock}.`,
    };
  }

  if (params.balance < params.minRedeemPoints) {
    return {
      eligible: false,
      pointsNeeded,
      reason: `Minimal saldo ${params.minRedeemPoints.toLocaleString("id-ID")} poin untuk menukar.`,
    };
  }

  if (params.balance < pointsNeeded) {
    return {
      eligible: false,
      pointsNeeded,
      reason: `Saldo poin kurang (butuh ${pointsNeeded.toLocaleString("id-ID")} poin).`,
    };
  }

  return {
    eligible: true,
    pointsNeeded,
    reason: null,
  };
}

/** Calculates total Rupiah value for a collector sale. */
export function calculateCollectorSaleTotal(
  liters: number,
  pricePerLiter: number,
): number {
  if (
    !Number.isFinite(liters) ||
    liters <= 0 ||
    !Number.isFinite(pricePerLiter) ||
    pricePerLiter <= 0
  ) {
    return 0;
  }
  const roundedLiters = Math.round(liters * 100) / 100;
  return Math.max(0, Math.round(roundedLiters * pricePerLiter));
}

/** Formats liters with Indonesian decimal comma, stripping trailing zeros. */
export function formatLiters(liters: number): string {
  const safe = Number.isFinite(liters) ? Math.round(liters * 100) / 100 : 0;
  if (Number.isInteger(safe)) {
    return `${safe.toLocaleString("id-ID")} L`;
  }
  return `${safe.toFixed(2).replace(/\.?0+$/, "").replace(".", ",")} L`;
}

/** Formats integer points with Indonesian thousands separator. */
export function formatPoints(points: number): string {
  const safe = Number.isFinite(points) ? Math.round(points) : 0;
  return `${safe.toLocaleString("id-ID")} poin`;
}
