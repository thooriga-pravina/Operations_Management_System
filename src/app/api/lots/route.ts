import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { OVERVIEW_READ_ROLES } from "@/lib/roles";
import {
  isApprovedQc,
  isRejectedQc,
  monthEndDate,
  shelfStatusAsOf,
} from "@/lib/quicklime";
import { getMasterSnapshot } from "@/lib/quicklime-server";
import { ensureSeeded } from "@/lib/seed";

export async function GET(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(OVERVIEW_READ_ROLES, "view Lot Summary");
  if ("response" in guard) return guard.response;

  const today = new Date().toISOString().slice(0, 10);
  const mode =
    request.nextUrl.searchParams.get("mode") === "month" ? "month" : "date";
  const selectedDate = request.nextUrl.searchParams.get("date") || today;
  const selectedMonth =
    request.nextUrl.searchParams.get("month") || today.slice(0, 7);

  const from = mode === "date" ? selectedDate : `${selectedMonth}-01`;
  const to = mode === "date" ? selectedDate : monthEndDate(selectedMonth);

  const [master, bags] = await Promise.all([
    getMasterSnapshot(),
    prisma.bag.findMany({
      where: {
        packedDate: { gte: from, lte: to },
      },
      include: {
        dispatchItems: { include: { dispatchBatch: true } },
      },
      orderBy: [{ packedDate: "desc" }, { lot: "asc" }],
    }),
  ]);

  const rules = {
    shelfLife: master.shelfLife,
    w1: master.w1,
    w2: master.w2,
    dead: master.dead,
  };

  const rank: Record<string, number> = {
    SAFE: 0,
    "1ST WARNING": 1,
    "2ND WARNING": 2,
    "DEAD WARNING": 3,
    EXPIRED: 4,
  };

  const grouped = new Map<
    string,
    {
      lot: string;
      packedDate: string;
      packedBags: number;
      packedQty: number;
      dispatchedBags: number;
      dispatchedQty: number;
      availableBags: number;
      availableQty: number;
      reQcPending: boolean;
      pendingQc: boolean;
      worstShelf: string;
    }
  >();

  for (const b of bags) {
    const key = b.lot || b.packingLot || "UNASSIGNED LOT";
    const isDisp = b.dispatchItems.some((di) =>
      isApprovedQc(di.dispatchBatch.qcStatus)
    );
    const isAlloc = b.dispatchItems.some(
      (di) => !isRejectedQc(di.dispatchBatch.qcStatus)
    );
    const sh = shelfStatusAsOf(b.packedDate, today, rules, isDisp, b.expiryDate);

    let g = grouped.get(key);
    if (!g) {
      g = {
        lot: key,
        packedDate: b.packedDate,
        packedBags: 0,
        packedQty: 0,
        dispatchedBags: 0,
        dispatchedQty: 0,
        availableBags: 0,
        availableQty: 0,
        reQcPending: false,
        pendingQc: false,
        worstShelf: "SAFE",
      };
      grouped.set(key, g);
    }

    if (b.packedDate < g.packedDate) g.packedDate = b.packedDate;
    g.packedBags += 1;
    g.packedQty += b.qty;
    if (isDisp) {
      g.dispatchedBags += 1;
      g.dispatchedQty += b.qty;
    }
    if (!isAlloc) {
      g.availableBags += 1;
      g.availableQty += b.qty;
      if (b.reQcRequired) g.reQcPending = true;
      if (!b.qualityApproved) g.pendingQc = true;
      if ((rank[sh.text] ?? 0) > (rank[g.worstShelf] ?? 0)) {
        g.worstShelf = sh.text;
      }
    }
  }

  const rows = Array.from(grouped.values()).map((g) => ({
    ...g,
    status:
      g.availableBags > 0
        ? g.reQcPending
          ? "RE-QC PENDING"
          : g.pendingQc
            ? "PENDING QC"
            : g.worstShelf
        : "FULLY DISPATCHED",
  }));

  return NextResponse.json({ mode, from, to, rows });
}
