import { mkdir, readFile, unlink, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";

const MAX_FILE_NAME = 180;

export function storageRoot(): string {
  const configured = process.env.STORAGE_DIR?.trim() || process.env.STORAGE_LOCAL_ROOT?.trim();
  return path.resolve(
    /* turbopackIgnore: true */ configured || path.join(process.cwd(), ".storage")
  );
}

export function sanitizeFileName(name: string): string {
  const base = path.basename(name || "file");
  const cleaned = base.replace(/[^a-zA-Z0-9._\- ]+/g, "_").slice(0, MAX_FILE_NAME);
  return cleaned || "file";
}

export function buildStorageKey(environmentId: string, fileName: string): string {
  return `${environmentId}/${randomUUID()}-${sanitizeFileName(fileName)}`;
}

function resolveKeyPath(key: string): string {
  const root = storageRoot();
  const target = path.resolve(root, key);
  if (target !== root && !target.startsWith(root + path.sep)) {
    throw new Error("INVALID_STORAGE_KEY");
  }
  return target;
}

export async function saveStorageFile(
  key: string,
  data: Uint8Array,
  _contentType?: string
): Promise<void> {
  const target = resolveKeyPath(key);
  await mkdir(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
  await writeFile(/* turbopackIgnore: true */ target, data);
}

export async function readStorageFile(key: string): Promise<Buffer> {
  return readFile(/* turbopackIgnore: true */ resolveKeyPath(key));
}

export async function deleteStorageFile(key: string): Promise<void> {
  try {
    await unlink(/* turbopackIgnore: true */ resolveKeyPath(key));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export function contentDisposition(fileName: string): string {
  const safe = sanitizeFileName(fileName).replace(/["\\]/g, "_");
  // Always download as an attachment: uploaded files are served from the app
  // origin and must never be rendered as active content (HTML/SVG XSS).
  return `attachment; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
