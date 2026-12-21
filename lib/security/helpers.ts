const LEADING_IP_CHARS = /^[a-fA-F0-9.:]+/;
const SAFE_HOST_REGEX = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;
const EOCD_SIGNATURE = 0x06054b50;
const CD_SIGNATURE = 0x02014b50;
const MAX_EOCD_SEARCH = 65_557; // 22-byte EOCD + 65535-byte comment max

function sanitizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const match = raw.trim().match(LEADING_IP_CHARS);
  if (!match) return null;
  const cleaned = match[0].slice(0, 64);
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Extracts a client IP while resisting client-prepended spoofed `x-forwarded-for` values.
 * Prefers trusted single-source proxy headers, then falls back to the LAST entry in XFF.
 */
export function extractClientIp(headers: Pick<Headers, "get">): string {
  const vercelXff = headers.get("x-vercel-forwarded-for");
  if (vercelXff) {
    const first = sanitizeIp(vercelXff.split(",")[0]);
    if (first) return first;
  }

  const cfIp = sanitizeIp(headers.get("cf-connecting-ip"));
  if (cfIp) return cfIp;

  const realIp = sanitizeIp(headers.get("x-real-ip"));
  if (realIp) return realIp;

  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((part) => sanitizeIp(part))
      .filter((part): part is string => part !== null);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }

  return "anon-client";
}

/**
 * Masks a 16-digit NIK for public confirmation (`••••••••••••XXXX`).
 */
export function maskNikForPublic(nik: string): string {
  const digits = nik.replace(/\D/g, "");
  if (digits.length === 16) {
    return `••••••••••••${digits.slice(-4)}`;
  }
  return "••••••••••••";
}

/**
 * Resolves the canonical origin for printed QR codes without trusting `x-forwarded-host`.
 */
export function resolveCanonicalAppOrigin(opts: {
  envAppUrl?: string;
  hostHeader?: string | null;
  protoHeader?: string | null;
  isProduction: boolean;
}): string {
  const trimmedEnv = opts.envAppUrl?.trim();
  if (trimmedEnv) {
    try {
      const parsed = new URL(trimmedEnv);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // Fall through to safe fallback below.
    }
  }

  if (!opts.isProduction) {
    const host = opts.hostHeader?.trim();
    if (host && SAFE_HOST_REGEX.test(host)) {
      const isLocal =
        host.startsWith("localhost") || host.startsWith("127.0.0.1");
      const rawProto = opts.protoHeader?.split(",")[0]?.trim().toLowerCase();
      const proto = isLocal
        ? "http"
        : rawProto === "http" || rawProto === "https"
          ? rawProto
          : "https";
      return `${proto}://${host}`;
    }
    return "http://localhost:3000";
  }

  return "https://localhost";
}

/**
 * Guards `.xlsx` uploads against non-ZIP payloads and zip-bomb archive expansion
 * by inspecting ZIP Central Directory metadata before passing bytes to ExcelJS.
 */
export function validateZipArchiveSafety(
  bytes: Uint8Array,
  opts?: { maxEntries?: number; maxUncompressedBytes?: number },
):
  | { ok: true; totalUncompressedBytes: number; entryCount: number }
  | { ok: false; message: string } {
  const maxEntries = opts?.maxEntries ?? 200;
  const maxUncompressedBytes = opts?.maxUncompressedBytes ?? 20 * 1024 * 1024;

  // Must start with ZIP local file header magic: PK\x03\x04
  if (
    bytes.length < 22 ||
    bytes[0] !== 0x50 ||
    bytes[1] !== 0x4b ||
    bytes[2] !== 0x03 ||
    bytes[3] !== 0x04
  ) {
    return {
      ok: false,
      message: "File bukan arsip Excel (.xlsx) yang valid.",
    };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const searchStart = Math.max(0, bytes.length - MAX_EOCD_SEARCH);
  let eocdOffset = -1;

  for (let i = bytes.length - 22; i >= searchStart; i -= 1) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset < 0) {
    return {
      ok: false,
      message: "Struktur arsip Excel (.xlsx) tidak valid atau rusak.",
    };
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  if (
    totalEntries === 0xffff ||
    cdSize === 0xffffffff ||
    cdOffset === 0xffffffff
  ) {
    return {
      ok: false,
      message: "Format ZIP64 tidak didukung untuk unggahan Excel.",
    };
  }

  if (totalEntries > maxEntries) {
    return {
      ok: false,
      message: `Arsip Excel memiliki terlalu banyak komponen (maksimal ${maxEntries}).`,
    };
  }

  if (cdOffset + cdSize > bytes.length || cdOffset > eocdOffset) {
    return {
      ok: false,
      message: "Metadata arsip Excel (.xlsx) tidak konsisten.",
    };
  }

  let cursor = cdOffset;
  let totalUncompressedBytes = 0;
  let entryCount = 0;

  while (entryCount < totalEntries) {
    if (cursor + 46 > bytes.length) {
      return {
        ok: false,
        message: "Metadata file di dalam arsip Excel terpotong.",
      };
    }

    if (view.getUint32(cursor, true) !== CD_SIGNATURE) {
      return {
        ok: false,
        message: "Struktur Central Directory arsip Excel tidak valid.",
      };
    }

    const uncompressedSize = view.getUint32(cursor + 24, true);
    if (uncompressedSize === 0xffffffff) {
      return {
        ok: false,
        message: "Ukuran file di dalam arsip Excel tidak didukung (ZIP64).",
      };
    }

    totalUncompressedBytes += uncompressedSize;
    if (totalUncompressedBytes > maxUncompressedBytes) {
      return {
        ok: false,
        message:
          "Ukuran isi file Excel setelah diekstrak melebihi batas aman (maks. 20 MB).",
      };
    }

    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    cursor += 46 + nameLen + extraLen + commentLen;
    entryCount += 1;
  }

  return { ok: true, totalUncompressedBytes, entryCount };
}
