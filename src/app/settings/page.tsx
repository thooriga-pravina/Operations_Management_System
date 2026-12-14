import { Suspense } from "react";
import { connection } from "next/server";
import { AppShell } from "@/components/AppShell";
import { SettingsClient } from "@/components/SettingsClient";
import { getMasterSnapshot } from "@/lib/quicklime-server";
import { requireServerUser } from "@/lib/server-guard";

async function SettingsContent() {
  await connection();
  const user = await requireServerUser();
  const master = await getMasterSnapshot();

  return (
    <AppShell user={user}>
      <SettingsClient initialMaster={master} userRole={user.role} />
    </AppShell>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Master Setup...
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
