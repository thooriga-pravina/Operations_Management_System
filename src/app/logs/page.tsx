import { Suspense } from "react";
import { connection } from "next/server";
import { AppShell } from "@/components/AppShell";
import { LogsClient } from "@/components/LogsClient";
import { queryScanLogs } from "@/lib/scan-logs-server";
import { PLANT_TZ_OFFSET_MINUTES } from "@/lib/scan-request-meta";
import { requirePageAccess } from "@/lib/server-guard";

function firstParam(
  val: string | string[] | undefined
): string | undefined {
  return Array.isArray(val) ? val[0] : val;
}

async function LogsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const [access, resolved] = await Promise.all([
    requirePageAccess("/logs"),
    searchParams,
  ]);
  if (access.restrictedView) return access.restrictedView;
  const user = access.user;

  const data = await queryScanLogs({
    bag: firstParam(resolved.bag),
    scanPreset: firstParam(resolved.scanPreset),
    scanDate: firstParam(resolved.scanDate),
    scanFrom: firstParam(resolved.scanFrom),
    scanTo: firstParam(resolved.scanTo),
    packedDate: firstParam(resolved.packedDate),
    packedFrom: firstParam(resolved.packedFrom),
    packedTo: firstParam(resolved.packedTo),
    role: firstParam(resolved.role),
    codeType: firstParam(resolved.codeType),
    q: firstParam(resolved.q),
    tzOffset: firstParam(resolved.tzOffset) ?? PLANT_TZ_OFFSET_MINUTES,
  });

  const navKey = JSON.stringify(data.appliedFilters);

  return (
    <AppShell user={user}>
      <LogsClient key={navKey} initialData={data} />
    </AppShell>
  );
}

export default function LogsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading scan logs...
        </div>
      }
    >
      <LogsContent searchParams={searchParams} />
    </Suspense>
  );
}
