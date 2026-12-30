import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { err, ok } from "@/lib/api/response";

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ projectId: string; mappingId: string }> }
) {
  const user = await requireUser();
  const { projectId, mappingId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  const mapping = await db.providerProduct.findUnique({
    where: { id: mappingId },
    include: { plan: { include: { product: { select: { projectId: true } } } } },
  });
  if (!mapping || mapping.plan.product.projectId !== projectId) {
    return err("NOT_FOUND", "نگاشت یافت نشد.", 404);
  }

  await db.providerProduct.delete({ where: { id: mappingId } });
  return ok({ ok: true });
}
