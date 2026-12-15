import { Suspense } from "react";
import { connection } from "next/server";
import { AppShell } from "@/components/AppShell";
import { QualityClient } from "@/components/QualityClient";
import {
  getMasterSnapshot,
  getQualityWorkbenchSnapshot,
} from "@/lib/quicklime-server";
import { requireServerUser } from "@/lib/server-guard";

async function QualityContent({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  await connection();
  const user = await requireServerUser();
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
