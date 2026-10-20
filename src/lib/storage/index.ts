import { randomUUID } from "crypto";
import {
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getR2Client, getR2Bucket } from "./r2-client";
import {
  validateUploadFile,
  type AllowedMimeType,
  type UploadConstraints,
} from "./validation";
import { errorSummary } from "@/lib/log-safe";
import { actionErrorMessage } from "@/lib/action-error";

export * from "./validation";

// Presigned URLs are time-limited on purpose — the bucket itself stays private.
// One hour is enough to render/download a file in a page view without leaving a
// long-lived public link.
export const DEFAULT_PRESIGN_EXPIRY_SECONDS = 60 * 60;

export type UploadResult =
  | { ok: true; key: string; mimeType: AllowedMimeType }
  | { ok: false; error: string };

/**
 * Validates (size + content signature) and uploads a file to R2. Returns the
 * stored object key on success — the caller persists that key, never a public
 * URL. `keyPrefix` lets callers namespace objects (e.g. "customers/<id>").
 * `constraints` tightens the size/type limits for a specific field (e.g. the
 * <=3 MB image-only customer photo) — see validateUploadFile.
 */
export async function uploadFile(params: {
  bytes: Uint8Array;
  declaredType?: string | null;
  keyPrefix?: string;
  constraints?: UploadConstraints;
}): Promise<UploadResult> {
  const validation = validateUploadFile(
    params.bytes,
    params.declaredType,
    params.constraints
  );
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  const prefix = params.keyPrefix
    ? `${params.keyPrefix.replace(/^\/+|\/+$/g, "")}/`
    : "";
  const key = `${prefix}${randomUUID()}.${validation.extension}`;

  try {
    await getR2Client().send(
      new PutObjectCommand({
        Bucket: getR2Bucket(),
        Key: key,
        Body: params.bytes,
        ContentType: validation.mimeType,
      })
    );
    return { ok: true, key, mimeType: validation.mimeType };
  } catch (e) {
    // Generic text + reference code; the log carries the same code + errorSummary.
    return { ok: false, error: actionErrorMessage(e, "storage:uploadFile", "Dosya yüklenemedi") };
  }
}

/**
 * Generates a short-lived presigned GET URL for secure access to a private
 * object. Throws on misconfiguration/SDK error — callers decide how to surface.
 */
export async function getPresignedDownloadUrl(
  key: string,
  expiresInSeconds: number = DEFAULT_PRESIGN_EXPIRY_SECONDS
): Promise<string> {
  return getSignedUrl(
    getR2Client(),
    new GetObjectCommand({ Bucket: getR2Bucket(), Key: key }),
    { expiresIn: expiresInSeconds }
  );
}

/**
 * Downloads an object's raw bytes by key (server-side use, e.g. re-reading a
 * stored .docx template to fill it). Throws on misconfiguration/SDK error or a
 * missing body — callers decide how to surface.
 */
export async function getFileBytes(key: string): Promise<Uint8Array> {
  const res = await getR2Client().send(
    new GetObjectCommand({ Bucket: getR2Bucket(), Key: key })
  );
  if (!res.Body) {
    throw new Error("Dosya içeriği alınamadı.");
  }
  return res.Body.transformToByteArray();
}

/** Deletes an object by key. Throws on SDK error — callers decide how to surface. */
export async function deleteFile(key: string): Promise<void> {
  await getR2Client().send(
    new DeleteObjectCommand({ Bucket: getR2Bucket(), Key: key })
  );
}

/**
 * Deletes an object after its DB row is already gone: never throws, so an R2
 * failure can't undo or fail the DB delete. Logs only `context` + errorSummary
 * (no key, no message). An orphaned object is left behind in that case.
 */
export async function deleteFileBestEffort(key: string | null | undefined, context: string): Promise<void> {
  if (!key) return;
  try {
    await deleteFile(key);
  } catch (e) {
    console.error(`R2 silme başarısız (${context}):`, errorSummary(e));
  }
}
