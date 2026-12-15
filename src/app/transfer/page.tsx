import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { TransferClient } from "@/components/TransferClient";
import { prisma } from "@/lib/prisma";
import {
  getBagAllocationMaps,
  getMasterSnapshot,
} from "@/lib/quicklime-server";
import { requirePageAccess } from "@/lib/server-guard";

async function TransferContent() {
  const { user, restrictedView } = await requirePageAccess("/transfer");
  if (restrictedView) return restrictedView;
  const today = new Date().toISOString().slice(0, 10);

  const [master, bags, { allocatedByBagId }, transfers] = await Promise.all([
    getMasterSnapshot(),
    prisma.bag.findMany({ orderBy: { packedDate: "asc" } }),
    getBagAllocationMaps(),
    prisma.stockTransfer.findMany({
      orderBy: { createdAt: "desc" },
      take: 250,
    }),
  ]);

  const available = bags.filter((b) => !allocatedByBagId.has(b.id));

  return (
    <AppShell user={user}>
      <TransferClient
        master={master}
        initialBags={available}
        initialTransfers={transfers}
        today={today}
      />
    </AppShell>
  );
}

export default function TransferPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Stock Transfer...
        </div>
      }
    >
      <TransferContent />
    </Suspense>
  );
}
