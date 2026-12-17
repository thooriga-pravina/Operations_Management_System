import { Suspense } from "react";
import { connection } from "next/server";
import { AppShell } from "@/components/AppShell";
import { DashboardClient } from "@/components/DashboardClient";
import { computeDashboardSnapshot } from "@/lib/quicklime-server";
import { requirePageAccess } from "@/lib/server-guard";

async function DashboardContent() {
  await connection();
  const { user, restrictedView } = await requirePageAccess("/dashboard");
  if (restrictedView) return restrictedView;
  const today = new Date().toISOString().slice(0, 10);
  const currentMonth = today.slice(0, 7);
  const snapshot = await computeDashboardSnapshot("date", today, currentMonth);

  return (
    <AppShell user={user}>
      <DashboardClient
        initialData={snapshot}
        initialDate={today}
        initialMonth={currentMonth}
      />
    </AppShell>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Quicklime dashboard...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
