"use client";

import {
  MAX_CANVAS_BASE64_LENGTH,
  buildCanvasEncodeLadder,
} from "./vision-helpers";
import type { VisionScanDocumentType } from "./vision-types";

/**
 * Converts a user-selected KTP/KK photo into a grayscale, resized JPEG data URL
 * entirely in the browser before uploading to the ZDR Vision endpoint.
 */
export async function preprocessIdentityImageToGrayscale(
  file: File,
  scanType: VisionScanDocumentType,
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("File yang dipilih harus berupa gambar (JPEG/PNG/WebP).");
  }

  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;
  let source: CanvasImageSource;
  let srcWidth: number;
  let srcHeight: number;

  try {
    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(file);
      source = bitmap;
      srcWidth = bitmap.width;
      srcHeight = bitmap.height;
    } else {
      objectUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Gagal membaca file gambar."));
        el.src = objectUrl!;
      });
      source = img;
      srcWidth = img.naturalWidth;
      srcHeight = img.naturalHeight;
    }

    if (!srcWidth || !srcHeight) {
      throw new Error("Dimensi gambar tidak valid.");
    }

    const ladder = buildCanvasEncodeLadder(scanType);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Browser tidak mendukung pemrosesan kanvas gambar.");
    }

    for (const step of ladder) {
      const longest = Math.max(srcWidth, srcHeight);
      const scale = longest > step.maxDimension ? step.maxDimension / longest : 1;
      const targetW = Math.max(1, Math.round(srcWidth * scale));
      const targetH = Math.max(1, Math.round(srcHeight * scale));

      canvas.width = targetW;
      canvas.height = targetH;
      ctx.drawImage(source, 0, 0, targetW, targetH);

      // Convert RGB to luminance grayscale to reduce upload size and honor ZDR minimization.
      const imageData = ctx.getImageData(0, 0, targetW, targetH);
      const data = imageData.data;
      for (let i = 0; i < data.length; i += 4) {
        const gray = Math.round(
          0.299 * (data[i] ?? 0) +
            0.587 * (data[i + 1] ?? 0) +
            0.114 * (data[i + 2] ?? 0),
        );
        data[i] = gray;
        data[i + 1] = gray;
        data[i + 2] = gray;
      }
      ctx.putImageData(imageData, 0, 0);

      const dataUrl = canvas.toDataURL("image/jpeg", step.quality);
      if (dataUrl.length <= MAX_CANVAS_BASE64_LENGTH) {
        return dataUrl;
      }
    }

    throw new Error(
      "Ukuran foto masih terlalu besar setelah kompresi. Coba ambil foto lebih dekat dan jelas.",
    );
  } finally {
    if (bitmap) {
      bitmap.close();
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
