import { Suspense } from "react";
import { connection } from "next/server";
import { AppShell } from "@/components/AppShell";
import { StockClient } from "@/components/StockClient";
import { prisma } from "@/lib/prisma";
import { shelfStatusAsOf } from "@/lib/quicklime";
import {
  getBagAllocationMaps,
  getMasterSnapshot,
} from "@/lib/quicklime-server";
import { requireServerUser } from "@/lib/server-guard";

async function StockContent() {
  await connection();
  const user = await requireServerUser();
  const today = new Date().toISOString().slice(0, 10);

  const [master, bags, { allocatedByBagId }] = await Promise.all([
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
      shelf: shelfStatusAsOf(b.packedDate, today, rules, false),
    }));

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
        bags={available}
        summary={{
          totalAvailable: available.length,
          totalQty: available.reduce((s, b) => s + b.qty, 0),
          pendingQc: available.filter((b) => !b.qualityApproved).length,
          counts,
        }}
      />
    </AppShell>
  );
}

export default function StockPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Stock &amp; Shelf Life...
        </div>
      }
    >
      <StockContent />
    </Suspense>
  );
}
