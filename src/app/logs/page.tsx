import { Suspense } from "react";
import { connection } from "next/server";
import { AppShell } from "@/components/AppShell";
import { LogsClient, type ScanLogRow } from "@/components/LogsClient";
import { prisma } from "@/lib/prisma";
import { requireServerUser } from "@/lib/server-guard";

async function LogsContent() {
  await connection();
  const user = await requireServerUser();

  const [rawLogs, roleCounts, uniqueBarcodeGroups] = await Promise.all([
    prisma.scanLog.findMany({
      orderBy: { scannedAt: "desc" },
      take: 150,
      include: {
        user: { select: { name: true } },
        servedImage: { select: { label: true } },
      },
    }),
    prisma.scanLog.groupBy({
      by: ["viewerRole"],
      _count: { _all: true },
    }),
    prisma.scanLog.groupBy({
      by: ["barcodeNo"],
      where: { barcodeNo: { not: "" } },
    }),
  ]);

  let publicScans = 0;
  let staffScans = 0;
  for (const row of roleCounts) {
    if (row.viewerRole === "public") publicScans += row._count._all;
    else if (row.viewerRole === "staff") staffScans += row._count._all;
  }

  const summary = {
    totalScans:
      roleCounts.reduce((sum, r) => sum + r._count._all, 0) ||
      publicScans + staffScans,
    publicScans,
    staffScans,
    uniqueBags: uniqueBarcodeGroups.length,
  };

  const logs: ScanLogRow[] = rawLogs.map((log) => ({
    id: log.id,
    barcodeNo: log.barcodeNo,
    codeType: log.codeType,
    viewerRole: log.viewerRole,
    servedMode: log.servedMode,
    userName: log.user?.name ?? null,
    servedImageLabel: log.servedImage?.label ?? null,
    ipHash: log.ipHash,
    userAgent: log.userAgent,
    scannedAt: log.scannedAt.toISOString(),
  }));

  return (
    <AppShell user={user}>
      <LogsClient logs={logs} summary={summary} />
    </AppShell>
  );
}

export default function LogsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading scan logs...
        </div>
      }
    >
      <LogsContent />
    </Suspense>
  );
}
