import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { resolveDataPlaneContext, resolveProjectUser, rejectCredentialScope } from "@/lib/auth/project/data-plane";
import { enforceQuota } from "@/lib/quotas/middleware";
import { checkQuota } from "@/lib/quotas";
import { checkRateLimitOrError } from "@/lib/security/rate-limit";
import { buildStorageKey, saveStorageFile, isAllowedUploadContentType } from "@/lib/storage";
import { err, ok } from "@/lib/api/response";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const { ctx } = await resolveDataPlaneContext();
  if (!ctx) return err("UNAUTHORIZED", "کلید API نامعتبر.", 401);
  const scopeDenied = rejectCredentialScope(ctx.credential, "write");
  if (scopeDenied) return scopeDenied;

  const rl = await checkRateLimitOrError(ctx.credential.id, "storage.upload", 20, 60_000);
  if (rl) return rl;

  const quotaErr = await enforceQuota(ctx, "api_requests");
  if (quotaErr) return quotaErr;

  const isService = ctx.credential.kind === "server_secret" || ctx.credential.kind === "admin";
  const { user } = await resolveProjectUser(ctx);
  if (!isService && !user) {
    return err("FORBIDDEN", "برای آپلود فایل باید کاربر احراز هویت شده باشید یا از کلید سرور استفاده کنید.", 403);
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return err("INVALID_BODY", "بدنه درخواست باید multipart/form-data باشد.", 400);
  }

  const file = form.get("file");
  if (!file || typeof file === "string") {
    return err("FILE_REQUIRED", "فایل ارسال نشده است.", 422);
  }
  if (file.size <= 0) return err("EMPTY_FILE", "فایل خالی است.", 422);
  if (file.size > MAX_UPLOAD_BYTES) {
    return err("FILE_TOO_LARGE", "حداکثر حجم مجاز برای هر فایل ۲۵ مگابایت است.", 413);
  }
  const contentType = file.type || "application/octet-stream";
  if (!isAllowedUploadContentType(contentType)) {
    return err("UNSUPPORTED_FILE_TYPE", "این نوع فایل مجاز نیست.", 415);
  }

  const storageQuota = await checkQuota(ctx.project.id, ctx.environment.id, "storage_bytes");
  if (!storageQuota.allowed || storageQuota.current + file.size > storageQuota.limit) {
    return err(
      "QUOTA_EXCEEDED",
      "سهمیه فضای ذخیره‌سازی این محیط پر شده است.",
      429,
      { metric: "storage_bytes", current: storageQuota.current, limit: storageQuota.limit }
    );
  }

  const key = buildStorageKey(ctx.environment.id, file.name);
  const bytes = new Uint8Array(await file.arrayBuffer());

  try {
    await saveStorageFile(key, bytes, contentType);
  } catch {
    return err("STORAGE_WRITE_FAILED", "ذخیره فایل روی سرور ناموفق بود.", 500);
  }

  const object = await db.storageObject.create({
    data: {
      projectId: ctx.project.id,
      environmentId: ctx.environment.id,
      key,
      fileName: file.name || "file",
      contentType,
      size: file.size,
      ownerUserId: user?.id ?? null,
      status: "active",
    },
  });

  return ok({
    object: {
      id: object.id,
      key: object.key,
      fileName: object.fileName,
      contentType: object.contentType,
      size: object.size,
      createdAt: object.createdAt,
    },
    downloadUrl: `/api/v1/storage/download/${object.key
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`,
  });
}
