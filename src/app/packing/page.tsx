import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { PackingClient } from "@/components/PackingClient";
import { prisma } from "@/lib/prisma";
import {
  getBagAllocationMaps,
  getMasterSnapshot,
} from "@/lib/quicklime-server";
import { requirePageAccess } from "@/lib/server-guard";

async function PackingContent() {
  const { user, restrictedView } = await requirePageAccess("/packing");
  if (restrictedView) return restrictedView;
  const today = new Date().toISOString().slice(0, 10);

  const [master, bags, { allocatedByBagId, approvedByBagId }, unusedTokens] =
    await Promise.all([
      getMasterSnapshot(),
      prisma.bag.findMany({
        where: { stockSource: "NORMAL" },
        orderBy: { createdAt: "desc" },
        take: 250,
      }),
      getBagAllocationMaps(),
      prisma.barcodeToken.findMany({
        where: { status: "UNUSED" },
        orderBy: { ordinal: "asc" },
        take: 200,
        select: { barcodeNo: true },
      }),
    ]);

  const rows = bags.map((b) => ({
    ...b,
    dispatchStatus: approvedByBagId.has(b.id)
      ? "DISPATCHED"
      : allocatedByBagId.has(b.id)
        ? "PENDING DISPATCH QC"
        : "AVAILABLE",
  }));

  return (
    <AppShell user={user}>
      <PackingClient
        master={master}
        initialBags={rows}
        initialUnused={unusedTokens}
        today={today}
      />
    </AppShell>
  );
}

export default function PackingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Packed Data...
        </div>
      }
    >
      <PackingContent />
    </Suspense>
  );
}
