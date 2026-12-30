import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { ok } from "@/lib/api/response";

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function GET() {
  const user = await requireUser();

  const memberships = await db.organizationMember.findMany({
    where: {
      userId: user.id,
      status: "active",
      organization: { status: "active", deletedAt: null },
    },
    select: { organizationId: true },
  });
  const orgIds = memberships.map((m) => m.organizationId);
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);

  const [
    orgs,
    projects,
    environments,
    credentials,
    auditLogs,
    members,
    usageEvents,
    recentLogs,
    topProjects,
  ] = await Promise.all([
      db.organization.count({ where: { id: { in: orgIds } } }),
      db.project.count({ where: { organizationId: { in: orgIds }, deletedAt: null } }),
      db.environment.count({
        where: { project: { organizationId: { in: orgIds }, deletedAt: null } },
      }),
      db.apiCredential.count({
        where: {
          environment: { project: { organizationId: { in: orgIds }, deletedAt: null } },
          status: "active",
        },
      }),
      db.auditLog.count({
        where: { organizationId: { in: orgIds }, actorType: "platform_user" },
      }),
      db.organizationMember.count({
        where: { organizationId: { in: orgIds }, status: "active" },
      }),
      db.usageEvent.findMany({
        where: {
          project: { organizationId: { in: orgIds }, deletedAt: null },
          occurredAt: { gte: since },
        },
        select: { quantity: true, occurredAt: true, metric: true },
        take: 20000,
        orderBy: { occurredAt: "asc" },
      }),
      db.auditLog.findMany({
        where: { organizationId: { in: orgIds } },
        orderBy: { createdAt: "desc" },
        take: 10,
        include: { actor: { select: { email: true, displayName: true } } },
      }),
      db.project.findMany({
        where: { organizationId: { in: orgIds }, deletedAt: null },
        select: {
          id: true,
          name: true,
          slug: true,
          description: true,
          status: true,
          createdAt: true,
          environments: {
            select: { id: true, name: true, type: true, status: true },
          },
          _count: { select: { environments: true, auditLogs: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 4,
      }),
    ]);

  const byDayMap: Record<string, number> = {};
  const byMetric: Record<string, number> = {};
  let usageTotal = 0;
  for (const event of usageEvents) {
    usageTotal += event.quantity;
    byMetric[event.metric] = (byMetric[event.metric] ?? 0) + event.quantity;
    const key = dayKey(event.occurredAt);
    byDayMap[key] = (byDayMap[key] ?? 0) + event.quantity;
  }

  const usageByDay: Array<{ date: string; value: number }> = [];
  for (let index = 29; index >= 0; index -= 1) {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - index);
    const key = dayKey(day);
    usageByDay.push({ date: key, value: byDayMap[key] ?? 0 });
  }

  return ok({
    user,
    stats: {
      orgs,
      projects,
      environments,
      credentials,
      auditLogs,
      requests: usageTotal,
      members,
    },
    recentLogs: recentLogs.map((log) => ({
      id: log.id,
      action: log.action,
      resourceType: log.resourceType,
      actorEmail: log.actor?.email ?? "system",
      createdAt: log.createdAt,
    })),
    usage: {
      total: usageTotal,
      byMetric,
      byDay: usageByDay,
    },
    projects: topProjects,
  });
}
