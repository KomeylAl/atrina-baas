"use client";

import { CredentialsView } from "@/components/dashboard/views/credentials-view";
import { useDashboardNavigate } from "@/components/dashboard/dashboard-chrome";

export default function CredentialsPage() {
  const navigate = useDashboardNavigate();
  return <CredentialsView onNavigate={navigate} />;
}
