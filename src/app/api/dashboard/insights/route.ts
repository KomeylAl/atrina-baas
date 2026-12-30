import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { ok } from "@/lib/api/response";

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * One aggregated read for the cross-project dashboard views (credentials,
 * audit trail, usage). It replaces the previous client-side waterfall that
 * fetched every organization → project → environment in sequence.
 */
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

  const [credentials, auditLogs, usageEvents, projects] = await Promise.all([
    db.apiCredential.findMany({
      where: {
        environment: {
          project: { organizationId: { in: orgIds }, deletedAt: null },
        },
      },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        kind: true,
        status: true,
        scopes: true,
        lastUsedAt: true,
        createdAt: true,
        expiresAt: true,
        environment: {
          select: {
            id: true,
            name: true,
            slug: true,
            project: { select: { id: true, name: true, slug: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.auditLog.findMany({
      where: { organizationId: { in: orgIds } },
      select: {
        id: true,
        action: true,
        actorType: true,
        resourceType: true,
        resourceId: true,
        createdAt: true,
        projectId: true,
        actor: { select: { email: true, displayName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db.usageEvent.findMany({
      where: {
        project: { organizationId: { in: orgIds }, deletedAt: null },
        occurredAt: { gte: since },
      },
      select: {
        projectId: true,
        metric: true,
        quantity: true,
        occurredAt: true,
      },
      take: 20000,
      orderBy: { occurredAt: "asc" },
    }),
    db.project.findMany({
      where: { organizationId: { in: orgIds }, deletedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        createdAt: true,
        _count: {
          select: { environments: true, auditLogs: true, usageEvents: true },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const projectNameById = new Map(projects.map((p) => [p.id, p.name]));

  const byMetric: Record<string, number> = {};
  const byProjectMap: Record<string, number> = {};
  const byDayMap: Record<string, number> = {};
  let totalUsage = 0;

  for (const event of usageEvents) {
    totalUsage += event.quantity;
    byMetric[event.metric] = (byMetric[event.metric] ?? 0) + event.quantity;
    byProjectMap[event.projectId] = (byProjectMap[event.projectId] ?? 0) + event.quantity;
    const day = event.occurredAt.toISOString().slice(0, 10);
    byDayMap[day] = (byDayMap[day] ?? 0) + event.quantity;
  }

  const byDay: Array<{ date: string; value: number }> = [];
  const first = startOfDay(since);
  for (let index = 0; index <= 30; index += 1) {
    const day = new Date(first);
    day.setDate(first.getDate() + index);
    const key = day.toISOString().slice(0, 10);
    byDay.push({ date: key, value: byDayMap[key] ?? 0 });
  }

  const byProject = Object.entries(byProjectMap)
    .map(([projectId, value]) => ({
      projectId,
      name: projectNameById.get(projectId) ?? "—",
      value,
    }))
    .sort((a, b) => b.value - a.value);

  const activeCredentials = credentials.filter((c) => c.status === "active").length;
  const expiringCredentials = credentials.filter(
    (c) =>
      c.status === "active" &&
      c.expiresAt &&
      new Date(c.expiresAt).getTime() - Date.now() < 7 * 24 * 3600 * 1000
  ).length;

  return ok({
    credentials,
    auditLogs,
    usage: {
      total: totalUsage,
      byMetric,
      byDay,
      byProject,
      eventCount: usageEvents.length,
    },
    projects,
    totals: {
      credentials: credentials.length,
      activeCredentials,
      expiringCredentials,
      auditLogs: auditLogs.length,
    },
  });
}
