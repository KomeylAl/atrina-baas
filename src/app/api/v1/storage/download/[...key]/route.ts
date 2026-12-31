import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { resolveDataPlaneContext, rejectCredentialScope } from "@/lib/auth/project/data-plane";
import { enforceQuota } from "@/lib/quotas/middleware";
import { checkRateLimitOrError } from "@/lib/security/rate-limit";
import { contentDisposition, readStorageFile } from "@/lib/storage";
import { err } from "@/lib/api/response";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ key: string[] }> }
) {
  const { ctx } = await resolveDataPlaneContext();
  if (!ctx) return err("UNAUTHORIZED", "کلید API نامعتبر.", 401);
  const scopeDenied = rejectCredentialScope(ctx.credential, "read");
  if (scopeDenied) return scopeDenied;

  const rl = await checkRateLimitOrError(ctx.credential.id, "storage.download", 60, 60_000);
  if (rl) return rl;

  const quotaErr = await enforceQuota(ctx, "api_requests");
  if (quotaErr) return quotaErr;

  const { key } = await params;
  const objectKey = key.map(decodeURIComponent).join("/");

  const object = await db.storageObject.findFirst({
    where: {
      key: objectKey,
      projectId: ctx.project.id,
      environmentId: ctx.environment.id,
      status: "active",
    },
  });
  if (!object) return err("NOT_FOUND", "فایل یافت نشد.", 404);

  try {
    const buffer = await readStorageFile(object.key);
    return new Response(new Uint8Array(buffer), {
      headers: {
        "content-type": object.contentType || "application/octet-stream",
        "content-length": String(buffer.length),
        "content-disposition": contentDisposition(object.fileName),
        "x-content-type-options": "nosniff",
        "cache-control": "private, max-age=0, must-revalidate",
      },
    });
  } catch {
    return err("FILE_MISSING", "فایل روی فضای ذخیره‌سازی یافت نشد.", 404);
  }
}
