import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { QC_REJECTED_LABEL, shelfStatusAsOf } from "@/lib/quicklime";
import {
  getBagAllocationMaps,
  getMasterSnapshot,
} from "@/lib/quicklime-server";
import { ensureSeeded } from "@/lib/seed";

export async function GET(request: NextRequest) {
  await ensureSeeded();
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase() ?? "";
  const statusFilter = request.nextUrl.searchParams.get("status")?.trim() ?? "";
  const locationFilter =
    request.nextUrl.searchParams.get("location")?.trim() ?? "";

  const [master, bags, { allocatedByBagId }] = await Promise.all([
    getMasterSnapshot(),
    prisma.bag.findMany({ orderBy: { packedDate: "asc" } }),
    getBagAllocationMaps(),
  ]);

  const today = new Date().toISOString().slice(0, 10);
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

  const filtered = available.filter((b) => {
    if (statusFilter && b.shelf.text !== statusFilter) return false;
    if (locationFilter && b.location !== locationFilter) return false;
    if (
      q &&
      ![b.barcodeNo, b.lot, b.packingLot, b.size, b.location, b.quality]
        .join(" ")
        .toLowerCase()
        .includes(q)
    ) {
      return false;
    }
    return true;
  });

  return NextResponse.json({
    bags: filtered,
    summary: {
      totalAvailable: available.length,
      totalQty: available.reduce((s, b) => s + b.qty, 0),
      pendingQc: available.filter(
        (b) => !b.qualityApproved && b.quality !== QC_REJECTED_LABEL
      ).length,
      counts,
    },
  });
}
