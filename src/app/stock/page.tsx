import { Suspense } from "react";
import { connection } from "next/server";
import { AppShell } from "@/components/AppShell";
import { StockClient } from "@/components/StockClient";
import { prisma } from "@/lib/prisma";
import { QC_REJECTED_LABEL, shelfStatusAsOf } from "@/lib/quicklime";
import {
  getBagAllocationMaps,
  getMasterSnapshot,
} from "@/lib/quicklime-server";
import { ROLE_META } from "@/lib/roles";
import { requirePageAccess } from "@/lib/server-guard";

async function StockContent({
  searchParams,
}: {
  searchParams: Promise<{ bucket?: string }>;
}) {
  await connection();
  const { user, restrictedView } = await requirePageAccess("/stock");
  if (restrictedView) return restrictedView;
  const resolvedSearch = await searchParams;
  const initialBucket = resolvedSearch.bucket?.trim() || "";
  const today = new Date().toISOString().slice(0, 10);

  const [master, bags, { allocatedByBagId, approvedByBagId }] =
    await Promise.all([
      getMasterSnapshot(),
      prisma.bag.findMany({ orderBy: { packedDate: "asc" } }),
      getBagAllocationMaps(),
    ]);

  const rules = {
    shelfLife: master.shelfLife,
    w1: master.w1,
    w2: master.w2,
    dead: master.dead,
  };

  const available = bags
    .filter((b) => !allocatedByBagId.has(b.id))
    .map((b) => ({
      ...b,
      shelf: shelfStatusAsOf(b.packedDate, today, rules, false, b.expiryDate),
    }));

  const batchMap = new Map<string, typeof bags>();
  for (const bag of bags) {
    const batchNo = bag.batchNo || bag.packingLot || bag.lot;
    if (!batchNo) continue;
    const group = batchMap.get(batchNo) ?? [];
    group.push(bag);
    batchMap.set(batchNo, group);
  }

  const batchSummaries = Array.from(batchMap.entries()).map(
    ([batchNo, batchBags]) => {
      const first = batchBags[0];
      return {
        batchNo,
        packedDate: first.packedDate,
        bagCount: batchBags.length,
        totalQty: batchBags.reduce((sum, bag) => sum + bag.qty, 0),
        locations: Array.from(new Set(batchBags.map((bag) => bag.location))),
        approvedCount: batchBags.filter((bag) => bag.qualityApproved).length,
        pendingCount: batchBags.filter((bag) => !bag.qualityApproved).length,
        dispatchedCount: batchBags.filter((bag) => approvedByBagId.has(bag.id))
          .length,
        availableCount: batchBags.filter((bag) => !allocatedByBagId.has(bag.id))
          .length,
        shelf: shelfStatusAsOf(
          first.packedDate,
          today,
          rules,
          false,
          first.expiryDate
        ),
      };
    }
  );

  const counts = {
    SAFE: available.filter((b) => b.shelf.text === "SAFE").length,
    "1ST WARNING": available.filter((b) => b.shelf.text === "1ST WARNING")
      .length,
    "2ND WARNING": available.filter((b) => b.shelf.text === "2ND WARNING")
      .length,
    "DEAD WARNING": available.filter((b) => b.shelf.text === "DEAD WARNING")
      .length,
    EXPIRED: available.filter((b) => b.shelf.text === "EXPIRED").length,
  };

  return (
    <AppShell user={user}>
      <StockClient
        key={initialBucket || "ALL"}
        initialBucket={initialBucket}
        bags={available}
        batchSummaries={batchSummaries}
        locations={master.locations}
        today={today}
        canEditExpiry={!ROLE_META[user.role].readOnly}
        summary={{
          totalAvailable: available.length,
          totalQty: available.reduce((s, b) => s + b.qty, 0),
          pendingQc: available.filter(
            (b) => !b.qualityApproved && b.quality !== QC_REJECTED_LABEL
          ).length,
          counts,
        }}
      />
    </AppShell>
  );
}

export default function StockPage({
  searchParams,
}: {
  searchParams: Promise<{ bucket?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Stock &amp; Shelf Life...
        </div>
      }
    >
      <StockContent searchParams={searchParams} />
    </Suspense>
  );
}
