import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { QualityClient } from "@/components/QualityClient";
import {
  getMasterSnapshot,
  getQualityWorkbenchSnapshot,
} from "@/lib/quicklime-server";
import { requirePageAccess } from "@/lib/server-guard";

async function QualityContent({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const { user, restrictedView } = await requirePageAccess("/quality");
  if (restrictedView) return restrictedView;
  const resolved = await searchParams;
  const initialCode = resolved.code?.trim() || "";
  const today = new Date().toISOString().slice(0, 10);

  const [master, workbench] = await Promise.all([
    getMasterSnapshot(),
    getQualityWorkbenchSnapshot(),
  ]);

  return (
    <AppShell user={user}>
      <QualityClient
        key={initialCode || "ALL"}
        master={master}
        initialPending={workbench.pendingBatches}
        initialApproved={workbench.approvedBatches}
        initialRejected={workbench.rejectedBags}
        initialReQc={workbench.reQcAvailable}
        today={today}
        initialCode={initialCode}
        userRole={user.role}
      />
    </AppShell>
  );
}

export default function QualityPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Quality Controller...
        </div>
      }
    >
      <QualityContent searchParams={searchParams} />
    </Suspense>
  );
}
