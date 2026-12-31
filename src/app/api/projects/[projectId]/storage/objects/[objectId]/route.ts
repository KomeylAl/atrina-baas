import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { recordAudit } from "@/lib/audit";
import { contentDisposition, deleteStorageFile, readStorageFile } from "@/lib/storage";
import { err, ok } from "@/lib/api/response";

async function resolveObject(projectId: string, objectId: string) {
  const object = await db.storageObject.findUnique({ where: { id: objectId } });
  if (!object || object.projectId !== projectId || object.status !== "active") return null;
  return object;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ projectId: string; objectId: string }> }
) {
  const user = await requireUser();
  const { projectId, objectId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);

  const object = await resolveObject(projectId, objectId);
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

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; objectId: string }> }
) {
  const user = await requireUser();
  const { projectId, objectId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  const object = await resolveObject(projectId, objectId);
  if (!object) return err("NOT_FOUND", "فایل یافت نشد.", 404);

  await deleteStorageFile(object.key);
  await db.storageObject.delete({ where: { id: object.id } });

  await recordAudit({
    actorId: user.id,
    action: "storage.delete",
    resourceType: "storage_object",
    resourceId: object.id,
    organizationId: ctx.organization.id,
    projectId,
    environmentId: object.environmentId,
    request: req,
    metadata: { fileName: object.fileName, size: object.size },
  });

  return ok({ ok: true });
}
