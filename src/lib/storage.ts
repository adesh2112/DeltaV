import crypto from "crypto";
import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import { createClient } from "@supabase/supabase-js";

const STORAGE_ROOT = path.resolve(process.cwd(), "storage");

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false },
  });
}

export function isSupabaseStorageConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.SUPABASE_STORAGE_BUCKET
  );
}

interface S3Config {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

function getS3Config(): S3Config | null {
  const endpoint = process.env.S3_ENDPOINT?.trim().replace(/\/+$/, "");
  const bucket = process.env.S3_BUCKET?.trim();
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;
  return {
    endpoint,
    region: process.env.S3_REGION?.trim() || "us-east-1",
    bucket,
    accessKeyId,
    secretAccessKey,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
  };
}

export function isS3StorageConfigured(): boolean {
  return getS3Config() !== null;
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data).digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function encodeS3Key(key: string): string {
  return key
    .replace(/^\/+/, "")
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

async function signedS3Request(
  cfg: S3Config,
  method: "PUT" | "GET" | "DELETE",
  storageKey: string,
  body?: Buffer,
  contentType?: string
): Promise<Response> {
  const encodedKey = encodeS3Key(storageKey);
  const endpointUrl = new URL(cfg.endpoint);
  const host = cfg.forcePathStyle
    ? endpointUrl.host
    : `${cfg.bucket}.${endpointUrl.host}`;
  const pathPrefix = endpointUrl.pathname.replace(/\/+$/, "");
  const canonicalUri = cfg.forcePathStyle
    ? `${pathPrefix}/${cfg.bucket}/${encodedKey}`
    : `${pathPrefix}/${encodedKey}`;
  const targetUrl = `${endpointUrl.protocol}//${host}${canonicalUri}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body ?? Buffer.alloc(0));

  const headersMap: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (contentType) headersMap["content-type"] = contentType;

  const sortedHeaderKeys = Object.keys(headersMap).sort();
  const canonicalHeaders = sortedHeaderKeys
    .map((k) => `${k}:${headersMap[k]}\n`)
    .join("");
  const signedHeaders = sortedHeaderKeys.join(";");
  const canonicalRequest = [
    method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, cfg.region);
  const kService = hmacSha256(kRegion, "s3");
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = crypto
    .createHmac("sha256", kSigning)
    .update(stringToSign)
    .digest("hex");

  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return fetch(targetUrl, {
    method,
    headers: {
      ...headersMap,
      Authorization: authorization,
    },
    body: body ? new Uint8Array(body) : undefined,
  });
}

export function getLocalStoragePath(storageKey: string): string {
  const normalized = storageKey.replace(/^\/+/, "").replace(/\.\./g, "");
  const resolved = path.resolve(STORAGE_ROOT, normalized);
  if (!resolved.startsWith(STORAGE_ROOT)) {
    throw new Error("Invalid storage path");
  }
  return resolved;
}

export async function ensureStorageDir(subPath = "") {
  const target = subPath
    ? path.dirname(getLocalStoragePath(subPath))
    : STORAGE_ROOT;
  await fsp.mkdir(target, { recursive: true });
}

export async function saveBufferToStorage(
  storageKey: string,
  buffer: Buffer,
  contentType = "application/octet-stream"
): Promise<string> {
  await ensureStorageDir(storageKey);
  const fullPath = getLocalStoragePath(storageKey);
  await fsp.writeFile(fullPath, buffer);

  const s3 = getS3Config();
  if (s3) {
    await signedS3Request(s3, "PUT", storageKey, buffer, contentType).catch(
      () => undefined
    );
  }

  const supabase = getSupabaseAdmin();
  const bucket = process.env.SUPABASE_STORAGE_BUCKET;
  if (supabase && bucket) {
    await supabase.storage
      .from(bucket)
      .upload(storageKey, buffer, { contentType, upsert: true })
      .catch(() => undefined);
  }

  return fullPath;
}

export async function appendChunkToStorage(
  storageKey: string,
  buffer: Buffer
): Promise<string> {
  await ensureStorageDir(storageKey);
  const fullPath = getLocalStoragePath(storageKey);
  await fsp.appendFile(fullPath, buffer);
  return fullPath;
}

export async function deleteFromStorage(storageKey: string | null | undefined) {
  if (!storageKey) return;
  try {
    const fullPath = getLocalStoragePath(storageKey);
    if (fs.existsSync(fullPath)) {
      await fsp.unlink(fullPath);
    }
  } catch {
    // ignore cleanup failures
  }

  const s3 = getS3Config();
  if (s3) {
    await signedS3Request(s3, "DELETE", storageKey).catch(() => undefined);
  }

  const supabase = getSupabaseAdmin();
  const bucket = process.env.SUPABASE_STORAGE_BUCKET;
  if (supabase && bucket) {
    await supabase.storage.from(bucket).remove([storageKey]).catch(() => undefined);
  }
}

export async function ensureLocalFileAvailable(
  storageKey: string
): Promise<string> {
  const fullPath = getLocalStoragePath(storageKey);
  if (fs.existsSync(fullPath)) {
    return fullPath;
  }

  const s3 = getS3Config();
  if (s3) {
    const res = await signedS3Request(s3, "GET", storageKey).catch(() => null);
    if (res && res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      await ensureStorageDir(storageKey);
      await fsp.writeFile(fullPath, buf);
      return fullPath;
    }
  }

  const supabase = getSupabaseAdmin();
  const bucket = process.env.SUPABASE_STORAGE_BUCKET;
  if (supabase && bucket) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .download(storageKey);
    if (!error && data) {
      const buf = Buffer.from(await data.arrayBuffer());
      await ensureStorageDir(storageKey);
      await fsp.writeFile(fullPath, buf);
      return fullPath;
    }
  }

  throw new Error(`Media file not found in storage: ${storageKey}`);
}
