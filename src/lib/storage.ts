import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const UPLOAD_ROOT = path.resolve(process.cwd(), "storage", "uploads");
const ATTACHMENT_ROOT = path.resolve(process.cwd(), "storage", "attachments");

const ALLOWED_UPLOAD_TYPES = new Map<string, string>([
  ["image/png", ".png"],
  ["image/jpeg", ".jpg"],
  ["image/webp", ".webp"],
]);

const ALLOWED_ATTACHMENT_EXTS = new Map<string, string>([
  [".pdf", "application/pdf"],
  [".doc", "application/msword"],
  [
    ".docx",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
  [".xls", "application/vnd.ms-excel"],
  [
    ".xlsx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ],
]);

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

interface SupabaseStorageConfig {
  url: string;
  key: string;
  imagesBucket: string;
  attachmentsBucket: string;
}

const ensuredBuckets = new Map<string, Promise<void>>();

function getSupabaseConfig(): SupabaseStorageConfig | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return {
    url,
    key,
    imagesBucket: process.env.SUPABASE_IMAGES_BUCKET?.trim() || "public-images",
    attachmentsBucket:
      process.env.SUPABASE_ATTACHMENTS_BUCKET?.trim() || "attachments",
  };
}

function assertSafeStorageKey(storageKey: string): string {
  const safeName = path.basename(storageKey);
  if (!safeName || safeName !== storageKey || safeName.includes("..")) {
    throw new Error("Invalid storage key.");
  }
  return safeName;
}

function resolveSafePath(root: string, storageKey: string): string {
  const safeName = assertSafeStorageKey(storageKey);
  const fullPath = path.resolve(root, safeName);
  if (!fullPath.startsWith(root + path.sep)) {
    throw new Error("Path traversal detected.");
  }
  return fullPath;
}

function supabaseAuthHeaders(
  key: string,
  extra?: Record<string, string>
): Record<string, string> {
  // Legacy JWT keys (eyJ...) expect Bearer + apikey; opaque sb_secret_ keys must not be sent as Bearer tokens.
  const base: Record<string, string> = key.startsWith("sb_secret_")
    ? { apikey: key }
    : { Authorization: `Bearer ${key}`, apikey: key };
  return extra ? { ...base, ...extra } : base;
}

async function ensureSupabaseBucket(
  cfg: SupabaseStorageConfig,
  bucket: string
): Promise<void> {
  const cacheKey = `${cfg.url}:${bucket}`;
  let pending = ensuredBuckets.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      try {
        const res = await fetch(`${cfg.url}/storage/v1/bucket`, {
          method: "POST",
          headers: supabaseAuthHeaders(cfg.key, {
            "Content-Type": "application/json",
          }),
          body: JSON.stringify({ id: bucket, name: bucket, public: false }),
        });
        if (!res.ok && res.status !== 409) {
          const text = await res.text().catch(() => "");
          if (!text.toLowerCase().includes("already exists")) {
            throw new Error(
              `Supabase bucket check failed (${res.status}): ${text}`
            );
          }
        }
      } catch (err) {
        ensuredBuckets.delete(cacheKey);
        throw err;
      }
    })();
    ensuredBuckets.set(cacheKey, pending);
  }
  return pending;
}

async function supabaseUploadObject(
  cfg: SupabaseStorageConfig,
  bucket: string,
  storageKey: string,
  data: Buffer | string,
  contentType: string,
  upsert: boolean
): Promise<void> {
  const safeKey = assertSafeStorageKey(storageKey);
  await ensureSupabaseBucket(cfg, bucket);
  const body =
    typeof data === "string" ? Buffer.from(data, "utf8") : new Uint8Array(data);
  const res = await fetch(
    `${cfg.url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeURIComponent(safeKey)}`,
    {
      method: "POST",
      headers: supabaseAuthHeaders(cfg.key, {
        "Content-Type": contentType,
        "x-upsert": upsert ? "true" : "false",
      }),
      body,
    }
  );
  if (!res.ok) {
    if (!upsert && (res.status === 400 || res.status === 409)) {
      const msg = await res.text().catch(() => "");
      if (msg.toLowerCase().includes("already exists") || msg.includes("409")) {
        return;
      }
    }
    const errText = await res.text().catch(() => "");
    throw new Error(`Supabase upload failed (${res.status}): ${errText}`);
  }
}

async function supabaseDownloadObject(
  cfg: SupabaseStorageConfig,
  bucket: string,
  storageKey: string
): Promise<Buffer> {
  const safeKey = assertSafeStorageKey(storageKey);
  const res = await fetch(
    `${cfg.url}/storage/v1/object/authenticated/${encodeURIComponent(bucket)}/${encodeURIComponent(safeKey)}`,
    {
      headers: supabaseAuthHeaders(cfg.key),
      cache: "no-store",
    }
  );
  if (!res.ok) {
    throw new Error(`Object not found in Supabase Storage (${res.status}).`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function supabaseDeleteObject(
  cfg: SupabaseStorageConfig,
  bucket: string,
  storageKey: string
): Promise<void> {
  const safeKey = assertSafeStorageKey(storageKey);
  await fetch(
    `${cfg.url}/storage/v1/object/${encodeURIComponent(bucket)}`,
    {
      method: "DELETE",
      headers: supabaseAuthHeaders(cfg.key, {
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({ prefixes: [safeKey] }),
    }
  ).catch(() => null);
}

function matchesImageSignature(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === "image/png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/webp") {
    return (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export async function saveUploadedImage(file: File): Promise<{
  storageKey: string;
  mimeType: string;
}> {
  const ext = ALLOWED_UPLOAD_TYPES.get(file.type);
  if (!ext) {
    throw new Error("Unsupported image format. Upload PNG, JPG, or WebP.");
  }
  if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Image must be between 1 byte and 5 MB.");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!matchesImageSignature(buffer, file.type)) {
    throw new Error("File contents do not match the declared image format.");
  }

  const storageKey = `${crypto.randomUUID()}${ext}`;
  const supa = getSupabaseConfig();
  if (supa) {
    await supabaseUploadObject(
      supa,
      supa.imagesBucket,
      storageKey,
      buffer,
      file.type,
      true
    );
    return { storageKey, mimeType: file.type };
  }

  await fs.mkdir(UPLOAD_ROOT, { recursive: true });
  await fs.writeFile(resolveSafePath(UPLOAD_ROOT, storageKey), buffer);
  return { storageKey, mimeType: file.type };
}

export async function readStoredImage(storageKey: string): Promise<Buffer> {
  const supa = getSupabaseConfig();
  if (supa) {
    return supabaseDownloadObject(supa, supa.imagesBucket, storageKey);
  }
  return fs.readFile(resolveSafePath(UPLOAD_ROOT, storageKey));
}

export async function ensureBuiltInAsset(
  storageKey: string,
  svgContent: string
): Promise<void> {
  const supa = getSupabaseConfig();
  if (supa) {
    await supabaseUploadObject(
      supa,
      supa.imagesBucket,
      storageKey,
      svgContent,
      "image/svg+xml",
      false
    );
    return;
  }

  await fs.mkdir(UPLOAD_ROOT, { recursive: true });
  const targetPath = resolveSafePath(UPLOAD_ROOT, storageKey);
  try {
    await fs.access(targetPath);
  } catch {
    await fs.writeFile(targetPath, svgContent, "utf8");
  }
}

export async function saveAttachmentFile(file: File): Promise<{
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}> {
  const ext = path.extname(file.name).toLowerCase();
  const mimeType = ALLOWED_ATTACHMENT_EXTS.get(ext);
  if (!mimeType) {
    throw new Error("Accepted attachments: PDF, DOC, DOCX, XLS, or XLSX.");
  }
  if (file.size === 0 || file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error("Attachment must be between 1 byte and 10 MB.");
  }

  const storageKey = `${crypto.randomUUID()}${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const supa = getSupabaseConfig();
  if (supa) {
    await supabaseUploadObject(
      supa,
      supa.attachmentsBucket,
      storageKey,
      buffer,
      mimeType,
      true
    );
  } else {
    await fs.mkdir(ATTACHMENT_ROOT, { recursive: true });
    await fs.writeFile(resolveSafePath(ATTACHMENT_ROOT, storageKey), buffer);
  }

  return {
    storageKey,
    fileName: path.basename(file.name).slice(0, 140),
    mimeType,
    sizeBytes: buffer.length,
  };
}

export async function readAttachmentFile(storageKey: string): Promise<Buffer> {
  const supa = getSupabaseConfig();
  if (supa) {
    return supabaseDownloadObject(supa, supa.attachmentsBucket, storageKey);
  }
  return fs.readFile(resolveSafePath(ATTACHMENT_ROOT, storageKey));
}

export async function deleteAttachmentFile(storageKey: string): Promise<void> {
  return deleteStoredObject("attachments", ATTACHMENT_ROOT, storageKey);
}

export async function deleteUploadedImage(storageKey: string): Promise<void> {
  return deleteStoredObject("images", UPLOAD_ROOT, storageKey);
}

async function deleteStoredObject(
  kind: "images" | "attachments",
  localRoot: string,
  storageKey: string
): Promise<void> {
  const supa = getSupabaseConfig();
  if (supa) {
    const bucket =
      kind === "images" ? supa.imagesBucket : supa.attachmentsBucket;
    await supabaseDeleteObject(supa, bucket, storageKey);
    return;
  }
  await fs.unlink(resolveSafePath(localRoot, storageKey)).catch(() => null);
}
