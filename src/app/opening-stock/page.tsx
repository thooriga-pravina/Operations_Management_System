import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { OpeningStockClient } from "@/components/OpeningStockClient";
import { prisma } from "@/lib/prisma";
import {
  getBagAllocationMaps,
  getMasterSnapshot,
} from "@/lib/quicklime-server";
import { requirePageAccess } from "@/lib/server-guard";

async function OpeningStockContent() {
  const { user, restrictedView } = await requirePageAccess("/opening-stock");
  if (restrictedView) return restrictedView;
  const today = new Date().toISOString().slice(0, 10);

  const [master, bags, { allocatedByBagId }, unusedTokens] = await Promise.all([
    getMasterSnapshot(),
    prisma.bag.findMany({
      where: { stockSource: "OPENING_STOCK" },
      orderBy: [{ openingStockAsOf: "desc" }, { createdAt: "desc" }],
    }),
    getBagAllocationMaps(),
    prisma.barcodeToken.findMany({
      where: { status: "UNUSED" },
      orderBy: { ordinal: "asc" },
      take: 500,
      select: { barcodeNo: true },
    }),
  ]);

  const groupsMap = new Map<
    string,
    {
      id: string;
      openingGroupNo: string;
      openingStockAsOf: string;
      manufacturingDate: string;
      size: string;
      quality: string;
      qualityApproved: boolean;
      bagsCount: number;
      importedQty: number;
      availableBags: number;
      availableQty: number;
      weightBasis: string;
      originalLegacyLot: string;
      location: string;
    }
  >();

  for (const b of bags) {
    const gid = b.openingGroupId || b.batchId;
    const isAvail = !allocatedByBagId.has(b.id);
    const existing = groupsMap.get(gid);
    if (!existing) {
      groupsMap.set(gid, {
        id: gid,
        openingGroupNo: b.openingGroupNo || b.batchNo,
        openingStockAsOf: b.openingStockAsOf,
        manufacturingDate: b.packedDate,
        size: b.size,
        quality: b.quality,
        qualityApproved: b.qualityApproved,
        bagsCount: 1,
        importedQty: b.qty,
        availableBags: isAvail ? 1 : 0,
        availableQty: isAvail ? b.qty : 0,
        weightBasis: b.weightBasis,
        originalLegacyLot: b.originalLegacyLot,
        location: b.location,
      });
    } else {
      existing.bagsCount += 1;
      existing.importedQty += b.qty;
      if (isAvail) {
        existing.availableBags += 1;
        existing.availableQty += b.qty;
      }
    }
  }

  return (
    <AppShell user={user}>
      <OpeningStockClient
        master={master}
        initialClosed={master.openingMigrationClosed}
        initialGroups={Array.from(groupsMap.values())}
        initialUnused={unusedTokens}
        initialStats={{
          totalBags: bags.length,
          totalQty: bags.reduce((s, b) => s + b.qty, 0),
          availableBags: bags.filter((b) => !allocatedByBagId.has(b.id)).length,
          availableQty: bags
            .filter((b) => !allocatedByBagId.has(b.id))
            .reduce((s, b) => s + b.qty, 0),
        }}
        today={today}
      />
    </AppShell>
  );
}

export default function OpeningStockPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Opening Stock Migration...
        </div>
      }
    >
      <OpeningStockContent />
    </Suspense>
  );
}
