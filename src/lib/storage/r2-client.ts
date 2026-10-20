import "server-only";
import { S3Client } from "@aws-sdk/client-s3";

// Cloudflare R2 is S3-compatible; we talk to it through the AWS S3 SDK.
// Credentials/config come from R2_* env vars (see .env.example). The client is
// cached on globalThis in dev to avoid piling up sockets across HMR reloads,
// mirroring the Prisma singleton in src/lib/prisma.ts.

const globalForR2 = globalThis as unknown as { r2Client?: S3Client };

type R2Config = {
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  endpoint: string;
};

function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function readR2Env(): R2Config {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET_NAME;

  // Prefer R2_ENDPOINT, but only if it's a real URL — a leftover placeholder
  // like "https://<account-id>.r2.cloudflarestorage.com" is not, so fall back to
  // the canonical endpoint derived from R2_ACCOUNT_ID instead of failing.
  const derived = accountId
    ? `https://${accountId}.r2.cloudflarestorage.com`
    : undefined;
  const explicit = process.env.R2_ENDPOINT;
  const endpoint = explicit && isValidHttpUrl(explicit) ? explicit : derived;

  if (!accessKeyId || !secretAccessKey || !bucket || !endpoint) {
    throw new Error(
      "R2 depolama yapılandırması eksik. R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, " +
        "R2_BUCKET_NAME ve R2_ENDPOINT (veya R2_ACCOUNT_ID) ortam değişkenlerini kontrol edin."
    );
  }

  return { accessKeyId, secretAccessKey, bucket, endpoint };
}

export function getR2Bucket(): string {
  return readR2Env().bucket;
}

export function getR2Client(): S3Client {
  if (globalForR2.r2Client) return globalForR2.r2Client;

  const { accessKeyId, secretAccessKey, endpoint } = readR2Env();
  const client = new S3Client({
    region: "auto",
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
  });

  if (process.env.NODE_ENV !== "production") {
    globalForR2.r2Client = client;
  }
  return client;
}
