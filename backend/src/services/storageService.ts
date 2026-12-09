import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { env } from "../config/env.js";
import { getDb, getSupabaseAdmin, getUploadsRoot } from "../db/database.js";
import { generateUuid } from "../utils/crypto.js";

export interface StoredImageResult {
  imagePath: string;
  mimeType: string;
  byteLength: number;
  width: number;
  height: number;
  buffer: Buffer;
}

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

/**
 * Validates, strips EXIF/GPS metadata, resizes to max 1280px, and compresses as JPEG/WebP
 * so no raw camera GPS metadata or sensitive personal EXIF tags are stored.
 */
export async function processAndStoreItemImage(
  rawBuffer: Buffer,
  originalMimeType: string,
  subdir: "items" | "floorplans" = "items"
): Promise<StoredImageResult> {
  if (!ALLOWED_MIME_TYPES.has(originalMimeType)) {
    throw new Error("Unsupported image format. Only JPEG, PNG, WEBP, and GIF are accepted.");
  }
  if (rawBuffer.byteLength > 8 * 1024 * 1024) {
    throw new Error("Image exceeds maximum 8 MB upload limit.");
  }

  // Strip all EXIF metadata by rotating based on orientation and re-encoding cleanly
  const pipeline = sharp(rawBuffer)
    .rotate()
    .resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true });

  const outputBuffer = await pipeline.jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  const metadata = await sharp(outputBuffer).metadata();

  const filename = `${generateUuid()}.jpg`;
  const relativeKey = `${subdir}/${filename}`;

  const supabase = getSupabaseAdmin();
  if (supabase && env.STORAGE_BACKEND === "supabase") {
    const bucket = subdir === "floorplans" ? env.SUPABASE_FLOORPLAN_BUCKET : env.SUPABASE_STORAGE_BUCKET;
    const { error } = await supabase.storage
      .from(bucket)
      .upload(relativeKey, outputBuffer, { contentType: "image/jpeg", upsert: false });
    if (error) {
      throw new Error(`Supabase Storage upload failed: ${error.message}`);
    }
    return {
      imagePath: `/api/uploads/${relativeKey}`,
      mimeType: "image/jpeg",
      byteLength: outputBuffer.byteLength,
      width: metadata.width ?? 0,
      height: metadata.height ?? 0,
      buffer: outputBuffer,
    };
  }

  const targetDir = path.join(getUploadsRoot(), subdir);
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(path.join(targetDir, filename), outputBuffer);

  // Also persist compressed JPEG bytes in SQLite as a fallback for ephemeral filesystems
  try {
    getDb()
      .prepare(`INSERT OR REPLACE INTO stored_media (relative_key, mime_type, data) VALUES (?, ?, ?)`)
      .run(relativeKey, "image/jpeg", outputBuffer);
  } catch {
    // Non-fatal if DB unavailable in unit tests
  }

  return {
    imagePath: `/uploads/${relativeKey}`,
    mimeType: "image/jpeg",
    byteLength: outputBuffer.byteLength,
    width: metadata.width ?? 0,
    height: metadata.height ?? 0,
    buffer: outputBuffer,
  };
}

export function readStoredImageBuffer(imagePath: string): Buffer | null {
  if (!imagePath) return null;
  const cleanRel = imagePath.replace(/^\/?(api\/)?uploads\//, "").replace(/^\/+/, "");
  const safePath = path.resolve(getUploadsRoot(), cleanRel);
  if (safePath.startsWith(getUploadsRoot()) && fs.existsSync(safePath)) {
    return fs.readFileSync(safePath);
  }
  try {
    const row = getDb()
      .prepare(`SELECT data FROM stored_media WHERE relative_key = ?`)
      .get(cleanRel) as { data: Uint8Array } | undefined;
    return row ? Buffer.from(row.data) : null;
  } catch {
    return null;
  }
}
