"use client";

import { MAX_SALES_BASE64_LENGTH } from "./helpers";

const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024;
const MAX_IMAGE_WIDTH = 1280;
const JPEG_PREFIX = "data:image/jpeg;base64,";

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error("File gambar tidak dapat dibaca. Pilih foto JPEG/PNG lain."));
    img.src = objectUrl;
  });
}

function estimateBase64Bytes(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

/**
 * Compresses a selected photo in-browser via HTML5 Canvas (max width 1280px,
 * JPEG quality 0.75 with 0.60 fallback) so payloads stay safe for Server Actions
 * and Cloudflare Workers.
 */
export async function compressSalesProofImage(
  file: File,
): Promise<{ base64Data: string; mimeType: "image/jpeg"; sizeBytes: number }> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Pilih file gambar (JPEG, PNG, atau WebP).");
  }
  if (file.size <= 0 || file.size > MAX_RAW_FILE_BYTES) {
    throw new Error("Ukuran foto maksimal 15 MB sebelum dikompres.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;
    if (naturalWidth <= 0 || naturalHeight <= 0) {
      throw new Error("Dimensi foto tidak valid.");
    }

    const scale =
      naturalWidth > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH / naturalWidth : 1;
    const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
    const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Browser tidak mendukung kompresi gambar.");
    }

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const encode = (quality: number): string => {
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      return dataUrl.startsWith(JPEG_PREFIX)
        ? dataUrl.slice(JPEG_PREFIX.length)
        : dataUrl.replace(/^data:[^;]+;base64,/, "");
    };

    let base64Data = encode(0.75);
    if (base64Data.length > MAX_SALES_BASE64_LENGTH) {
      base64Data = encode(0.6);
    }

    if (!base64Data || base64Data.length > MAX_SALES_BASE64_LENGTH) {
      throw new Error(
        "Foto masih terlalu besar setelah dikompres. Coba ambil ulang dengan resolusi lebih kecil.",
      );
    }

    return {
      base64Data,
      mimeType: "image/jpeg",
      sizeBytes: estimateBase64Bytes(base64Data),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
