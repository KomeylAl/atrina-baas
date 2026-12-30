import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser, requireUser } from "@/lib/auth/session";
import { recordAudit } from "@/lib/audit";
import { ok, err } from "@/lib/api/response";
import { z } from "zod";
import { firstZodIssue } from "@/lib/api/zod";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return err("UNAUTHORIZED", "نشست فعال یافت نشد.", 401);
  return ok({ user });
}

const updateSchema = z.object({
  displayName: z.string().trim().min(1).max(80).nullable(),
});

export async function PATCH(req: NextRequest) {
  const user = await requireUser();
  let parsed;
  try {
    parsed = updateSchema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "ورودی نامعتبر", 422);
  }

  await db.platformUser.update({
    where: { id: user.id },
    data: { displayName: parsed.displayName },
  });

  await recordAudit({
    actorId: user.id,
    action: "platform_user.update",
    resourceType: "platform_user",
    resourceId: user.id,
    request: req,
    metadata: { displayName: parsed.displayName },
  });

  const updated = await getCurrentUser();
  return ok({ user: updated });
}
