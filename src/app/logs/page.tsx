import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { LogsClient, type ScanLogRow } from "@/components/LogsClient";
import { prisma } from "@/lib/prisma";
import { requireServerUser } from "@/lib/server-guard";

async function LogsContent() {
  const user = await requireServerUser();

  const rawLogs = await prisma.scanLog.findMany({
    orderBy: { scannedAt: "desc" },
    take: 150,
    include: {
      user: { select: { name: true } },
      servedImage: { select: { label: true } },
    },
  });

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
      <LogsClient logs={logs} />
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
