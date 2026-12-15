import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { DispatchClient } from "@/components/DispatchClient";
import { prisma } from "@/lib/prisma";
import { isApprovedQc, shelfStatusAsOf } from "@/lib/quicklime";
import {
  computePoSupplyRows,
  getBagAllocationMaps,
  getMasterSnapshot,
} from "@/lib/quicklime-server";
import { requirePageAccess } from "@/lib/server-guard";

async function DispatchContent({
  searchParams,
}: {
  searchParams: Promise<{ poId?: string }>;
}) {
  const { user, restrictedView } = await requirePageAccess("/dispatch");
  if (restrictedView) return restrictedView;
  const resolvedSearch = await searchParams;
  const initialPoId = resolvedSearch.poId?.trim() || "";
  const today = new Date().toISOString().slice(0, 10);
  const shareMonth = today.slice(0, 7);

  const [master, bags, { allocatedByBagId }, batches, poRows] =
    await Promise.all([
      getMasterSnapshot(),
      prisma.bag.findMany({
        where: { qualityApproved: true },
        orderBy: [{ packedDate: "asc" }, { barcodeNo: "asc" }],
      }),
      getBagAllocationMaps(),
      prisma.dispatchBatch.findMany({
        include: { items: true },
        orderBy: [{ dispatchDate: "desc" }, { createdAt: "desc" }],
        take: 120,
      }),
      computePoSupplyRows(),
    ]);

  const rules = {
    shelfLife: master.shelfLife,
    w1: master.w1,
    w2: master.w2,
    dead: master.dead,
  };

  const availableBags = bags
    .filter((b) => !allocatedByBagId.has(b.id))
    .map((b) => ({
      ...b,
      shelf: shelfStatusAsOf(b.packedDate, today, rules, false, b.expiryDate),
    }));

  const openPOs = poRows.filter(
    (p) =>
      p.status !== "Cancelled" &&
      p.status !== "Closed" &&
      p.balance > 0.0005
  );

  const approvedInMonth = batches.filter(
    (b) =>
      isApprovedQc(b.qcStatus) && b.dispatchDate.slice(0, 7) === shareMonth
  );
  const transporterMap = new Map<
    string,
    { name: string; qty: number; trips: number }
  >();
  for (const b of approvedInMonth) {
    const name = b.transporterName || "Unassigned";
    const row = transporterMap.get(name) ?? { name, qty: 0, trips: 0 };
    row.qty += b.packingTotalQty;
    row.trips += 1;
    transporterMap.set(name, row);
  }

  return (
    <AppShell user={user}>
      <DispatchClient
        key={initialPoId || "DEFAULT"}
        master={master}
        initialAvailable={availableBags}
        initialOpenPOs={openPOs}
        initialBatches={batches.map((b) => {
          const dates = b.items.map((it) => it.packedDate).sort();
          return {
            ...b,
            sizesText: Array.from(new Set(b.items.map((it) => it.size))).join(
              " + "
            ),
            bagsCount: b.items.length,
            lotsCount: new Set(b.items.map((it) => it.lot)).size,
            oldestPacked: dates[0] ?? "",
            newestPacked: dates[dates.length - 1] ?? "",
          };
        })}
        initialShareMonth={shareMonth}
        initialTransporterShare={Array.from(transporterMap.values()).sort(
          (a, b) => b.qty - a.qty
        )}
        initialTotalQty={approvedInMonth.reduce(
          (s, b) => s + b.packingTotalQty,
          0
        )}
        initialTotalTrucks={approvedInMonth.length}
        today={today}
        initialPoId={initialPoId}
      />
    </AppShell>
  );
}

export default function DispatchPage({
  searchParams,
}: {
  searchParams: Promise<{ poId?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Truck Dispatch...
        </div>
      }
    >
      <DispatchContent searchParams={searchParams} />
    </Suspense>
  );
}
