import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import {
  saveStorageFile as saveLocalFile,
  readStorageFile as readLocalFile,
  deleteStorageFile as deleteLocalFile,
} from "./local";

export {
  sanitizeFileName,
  buildStorageKey,
  contentDisposition,
} from "./local";

export type StorageDriver = "local" | "arvanstorage" | "s3";

const ACTIVE_CONTENT_TYPES = new Set([
  "text/html",
  "application/xhtml+xml",
  "image/svg+xml",
  "text/javascript",
  "application/javascript",
  "application/x-javascript",
  "text/x-javascript",
]);

export function isAllowedUploadContentType(contentType: string | null | undefined): boolean {
  const base = (contentType ?? "").split(";")[0].trim().toLowerCase();
  return !ACTIVE_CONTENT_TYPES.has(base);
}

export function getStorageDriver(): StorageDriver {
  const raw = (process.env.STORAGE_DRIVER ?? "local").trim().toLowerCase();
  if (raw === "arvanstorage" || raw === "s3") return raw;
  return "local";
}

function isObjectStorageEnabled(): boolean {
  return getStorageDriver() !== "local";
}

let s3Client: S3Client | null = null;

function storageBucket(): string {
  const bucket =
    process.env.STORAGE_BUCKET_PRIVATE?.trim() ||
    process.env.STORAGE_BUCKET_PUBLIC?.trim() ||
    process.env.STORAGE_BUCKET?.trim();
  if (!bucket) throw new Error("STORAGE_BUCKET_NOT_CONFIGURED");
  return bucket;
}

function getS3Client(): S3Client {
  if (s3Client) return s3Client;
  const endpoint = process.env.STORAGE_ENDPOINT?.trim();
  const region = process.env.STORAGE_REGION?.trim() || "eu-west1";
  const accessKeyId = process.env.STORAGE_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.STORAGE_SECRET_ACCESS_KEY?.trim();
  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error("STORAGE_NOT_CONFIGURED");
  }
  s3Client = new S3Client({
    region,
    endpoint,
    forcePathStyle: process.env.STORAGE_FORCE_PATH_STYLE === "true",
    credentials: { accessKeyId, secretAccessKey },
  });
  return s3Client;
}

export async function saveStorageFile(
  key: string,
  data: Uint8Array,
  contentType?: string
): Promise<void> {
  if (!isObjectStorageEnabled()) {
    return saveLocalFile(key, data, contentType);
  }
  await getS3Client().send(
    new PutObjectCommand({
      Bucket: storageBucket(),
      Key: key,
      Body: data,
      ContentType: contentType || "application/octet-stream",
    })
  );
}

export async function readStorageFile(key: string): Promise<Buffer> {
  if (!isObjectStorageEnabled()) {
    return readLocalFile(key);
  }
  const response = await getS3Client().send(
    new GetObjectCommand({ Bucket: storageBucket(), Key: key })
  );
  if (!response.Body) throw new Error("STORAGE_OBJECT_EMPTY");
  const bytes = await response.Body.transformToByteArray();
  return Buffer.from(bytes);
}

export async function deleteStorageFile(key: string): Promise<void> {
  if (!isObjectStorageEnabled()) {
    return deleteLocalFile(key);
  }
  await getS3Client().send(
    new DeleteObjectCommand({ Bucket: storageBucket(), Key: key })
  );
}
