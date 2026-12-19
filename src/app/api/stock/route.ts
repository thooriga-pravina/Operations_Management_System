import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { QC_REJECTED_LABEL, shelfStatusAsOf } from "@/lib/quicklime";
import {
  getBagAllocationMaps,
  getMasterSnapshot,
} from "@/lib/quicklime-server";
import { OVERVIEW_READ_ROLES, TRANSFER_WRITE_ROLES } from "@/lib/roles";
import { isValidYmd } from "@/lib/scan-request-meta";
import { ensureSeeded } from "@/lib/seed";

export async function GET(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(OVERVIEW_READ_ROLES, "view Live Stock");
  if ("response" in guard) return guard.response;

  const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase() ?? "";
  const statusFilter = request.nextUrl.searchParams.get("status")?.trim() ?? "";
  const locationFilter =
    request.nextUrl.searchParams.get("location")?.trim() ?? "";

  const [master, bags, { allocatedByBagId, approvedByBagId }] =
    await Promise.all([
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
      const shelf = shelfStatusAsOf(
        first.packedDate,
        today,
        rules,
        false,
        first.expiryDate
      );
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
        shelf,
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
    batchSummaries,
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

export async function PATCH(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    TRANSFER_WRITE_ROLES,
    "update bag expiry date or location"
  );
  if ("response" in guard) return guard.response;

  const body = (await request.json()) as {
    bagIds?: string[];
    expiryDate?: string;
    location?: string;
    remarks?: string;
  };

  const bagIds = Array.isArray(body.bagIds)
    ? body.bagIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    : [];
  const nextExpiry = body.expiryDate?.trim() ?? "";
  const nextLocation = body.location?.trim() ?? "";
  const remarks = body.remarks?.trim() ?? "";

  if (bagIds.length === 0) {
    return NextResponse.json(
      { error: "Select at least one bag to update." },
      { status: 400 }
    );
  }
  if (!isValidYmd(nextExpiry)) {
    return NextResponse.json(
      { error: "Enter a valid expiry date (YYYY-MM-DD)." },
      { status: 400 }
    );
  }

  const [{ allocatedByBagId }, targetBags] = await Promise.all([
    getBagAllocationMaps(),
    prisma.bag.findMany({ where: { id: { in: bagIds } } }),
  ]);

  if (targetBags.length !== bagIds.length) {
    return NextResponse.json(
      { error: "One or more selected bags do not exist." },
      { status: 404 }
    );
  }

  const locked = targetBags.find((b) => allocatedByBagId.has(b.id));
  if (locked) {
    return NextResponse.json(
      {
        error: `Bag ${locked.barcodeNo} is assigned to a truck dispatch and cannot change expiry.`,
      },
      { status: 400 }
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const transferId = `MOVE-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  await prisma.$transaction(async (tx) => {
    for (const b of targetBags) {
      const shouldMove = Boolean(nextLocation && nextLocation !== b.location);
      if (shouldMove) {
        await tx.stockTransfer.create({
          data: {
            transferId,
            date: today,
            bagId: b.id,
            barcodeNo: b.barcodeNo,
            lot: b.lot || b.packingLot,
            packedDate: b.packedDate,
            size: b.size,
            quality: b.quality,
            qty: b.qty,
            fromLocation: b.location,
            toLocation: nextLocation,
            by: guard.user.name,
            reason: "Expiry date update / storage move",
            remarks: remarks || `Expiry set to ${nextExpiry}`,
          },
        });
      }
      await tx.bag.update({
        where: { id: b.id },
        data: {
          expiryDate: nextExpiry,
          ...(shouldMove
            ? {
                originalLocation: b.originalLocation || b.location,
                location: nextLocation,
              }
            : {}),
        },
      });
    }
  });

  return NextResponse.json({
    updatedCount: targetBags.length,
    expiryDate: nextExpiry,
    location: nextLocation || null,
  });
}
