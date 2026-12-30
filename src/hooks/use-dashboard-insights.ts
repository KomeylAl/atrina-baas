"use client";

import { useQuery } from "@tanstack/react-query";

export type InsightsCredential = {
  id: string;
  name: string;
  keyPrefix: string;
  kind: string;
  status: string;
  scopes: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  expiresAt: string | null;
  environment: {
    id: string;
    name: string;
    slug: string;
    project: { id: string; name: string; slug: string };
  };
};

export type InsightsAuditLog = {
  id: string;
  action: string;
  actorType: string;
  resourceType: string | null;
  resourceId: string | null;
  createdAt: string;
  projectId: string | null;
  actor: { email: string | null; displayName: string | null } | null;
};

export type InsightsUsage = {
  total: number;
  byMetric: Record<string, number>;
  byDay: Array<{ date: string; value: number }>;
  byProject: Array<{ projectId: string; name: string; value: number }>;
  eventCount: number;
};

export type InsightsProject = {
  id: string;
  name: string;
  slug: string;
  status: string;
  createdAt: string;
  _count: { environments: number; auditLogs: number; usageEvents: number };
};

export type DashboardInsights = {
  credentials: InsightsCredential[];
  auditLogs: InsightsAuditLog[];
  usage: InsightsUsage;
  projects: InsightsProject[];
  totals: {
    credentials: number;
    activeCredentials: number;
    expiringCredentials: number;
    auditLogs: number;
  };
};

export function useDashboardInsights() {
  return useQuery<DashboardInsights>({
    queryKey: ["dashboard", "insights"],
    queryFn: async () => {
      const response = await fetch("/api/dashboard/insights");
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.error?.message ?? "خطا در دریافت اطلاعات");
      }
      return json.data as DashboardInsights;
    },
    staleTime: 60 * 1000,
  });
}
