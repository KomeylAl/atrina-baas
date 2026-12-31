import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { recordAudit } from "@/lib/audit";
import { checkQuota } from "@/lib/quotas";
import { buildStorageKey, saveStorageFile, isAllowedUploadContentType } from "@/lib/storage";
import { err, ok } from "@/lib/api/response";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const user = await requireUser();
  const { projectId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);

  const url = new URL(req.url);
  const envId = url.searchParams.get("envId");
  const where: Record<string, unknown> = { projectId, status: "active" };
  if (envId) where.environmentId = envId;

  const [objects, total] = await Promise.all([
    db.storageObject.findMany({
      where,
      include: { environment: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    db.storageObject.aggregate({
      where,
      _sum: { size: true },
    }),
  ]);

  return ok({
    objects: objects.map((object) => ({
      id: object.id,
      key: object.key,
      fileName: object.fileName,
      contentType: object.contentType,
      size: object.size,
      ownerUserId: object.ownerUserId,
      environment: object.environment,
      createdAt: object.createdAt,
    })),
    totalBytes: total._sum.size ?? 0,
    count: objects.length,
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const user = await requireUser();
  const { projectId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return err("INVALID_BODY", "بدنه درخواست باید multipart/form-data باشد.", 400);
  }

  const environmentId = String(form.get("environmentId") ?? "");
  const file = form.get("file");
  if (!environmentId) return err("ENV_REQUIRED", "محیط را انتخاب کنید.", 422);
  if (!file || typeof file === "string") return err("FILE_REQUIRED", "فایل ارسال نشده است.", 422);
  if (file.size <= 0) return err("EMPTY_FILE", "فایل خالی است.", 422);
  if (file.size > MAX_UPLOAD_BYTES) {
    return err("FILE_TOO_LARGE", "حداکثر حجم مجاز برای هر فایل ۲۵ مگابایت است.", 413);
  }
  const contentType = file.type || "application/octet-stream";
  if (!isAllowedUploadContentType(contentType)) {
    return err("UNSUPPORTED_FILE_TYPE", "این نوع فایل مجاز نیست.", 415);
  }

  const environment = await db.environment.findUnique({ where: { id: environmentId } });
  if (!environment || environment.projectId !== projectId) {
    return err("NOT_FOUND", "محیط یافت نشد.", 404);
  }

  const storageQuota = await checkQuota(projectId, environmentId, "storage_bytes");
  if (!storageQuota.allowed || storageQuota.current + file.size > storageQuota.limit) {
    return err(
      "QUOTA_EXCEEDED",
      "سهمیه فضای ذخیره‌سازی این محیط پر شده است.",
      429,
      { metric: "storage_bytes", current: storageQuota.current, limit: storageQuota.limit }
    );
  }

  const key = buildStorageKey(environmentId, file.name);
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    await saveStorageFile(key, bytes, contentType);
  } catch {
    return err("STORAGE_WRITE_FAILED", "ذخیره فایل روی سرور ناموفق بود.", 500);
  }

  const object = await db.storageObject.create({
    data: {
      projectId,
      environmentId,
      key,
      fileName: file.name || "file",
      contentType,
      size: file.size,
      status: "active",
    },
  });

  await recordAudit({
    actorId: user.id,
    action: "storage.upload",
    resourceType: "storage_object",
    resourceId: object.id,
    organizationId: ctx.organization.id,
    projectId,
    environmentId,
    request: req,
    metadata: { fileName: object.fileName, size: object.size, contentType: object.contentType },
  });

  return ok({
    object: {
      id: object.id,
      key: object.key,
      fileName: object.fileName,
      contentType: object.contentType,
      size: object.size,
      environment: { id: environment.id, name: environment.name },
      createdAt: object.createdAt,
    },
  });
}
