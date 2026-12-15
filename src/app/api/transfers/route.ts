import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { TRANSFER_WRITE_ROLES } from "@/lib/roles";
import { ensureSeeded } from "@/lib/seed";

export async function GET() {
  await ensureSeeded();
  const guard = await requireApiRoles(
    TRANSFER_WRITE_ROLES,
    "view Stock Transfers"
  );
  if ("response" in guard) return guard.response;

  const transfers = await prisma.stockTransfer.findMany({
    orderBy: { createdAt: "desc" },
    take: 250,
  });

  return NextResponse.json({ transfers });
}

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    TRANSFER_WRITE_ROLES,
    "relocate stock between warehouse bays"
  );
  if ("response" in guard) return guard.response;

  const body = (await request.json()) as {
    date?: string;
    fromLocation?: string;
    toLocation?: string;
    by?: string;
    reason?: string;
    remarks?: string;
    bagIds?: string[];
  };

  const date = body.date?.trim() ?? "";
  const fromLocation = body.fromLocation?.trim() ?? "";
  const toLocation = body.toLocation?.trim() ?? "";
  const by = body.by?.trim() ?? "";
  const reason = body.reason?.trim() ?? "";
  const remarks = body.remarks?.trim() ?? "";
  const bagIds = Array.isArray(body.bagIds) ? body.bagIds : [];

  if (!date || !fromLocation || !toLocation || !by || !reason) {
    return NextResponse.json(
      {
        error:
          "Transfer date, source, destination, transferred by, and reason are required.",
      },
      { status: 400 }
    );
  }
  if (fromLocation === toLocation) {
    return NextResponse.json(
      { error: "Source and destination locations must be different." },
      { status: 400 }
    );
  }
  if (bagIds.length === 0) {
    return NextResponse.json(
      { error: "Select at least one available bag to transfer." },
      { status: 400 }
    );
  }

  const bags = await prisma.bag.findMany({
    where: {
      id: { in: bagIds },
      location: fromLocation,
    },
    include: {
      dispatchItems: { include: { dispatchBatch: true } },
    },
  });

  const eligible = bags.filter(
    (b) =>
      !b.dispatchItems.some(
        (di) => !/reject|return/i.test(di.dispatchBatch.qcStatus)
      )
  );

  if (eligible.length === 0) {
    return NextResponse.json(
      { error: "No eligible unallocated bags found in the source location." },
      { status: 400 }
    );
  }

  const transferId = `MOVE-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  await prisma.$transaction(async (tx) => {
    for (const b of eligible) {
      await tx.stockTransfer.create({
        data: {
          transferId,
          date,
          bagId: b.id,
          barcodeNo: b.barcodeNo,
          lot: b.lot || b.packingLot,
          packedDate: b.packedDate,
          size: b.size,
          quality: b.quality,
          qty: b.qty,
          fromLocation,
          toLocation,
          by,
          reason,
          remarks,
        },
      });
      await tx.bag.update({
        where: { id: b.id },
        data: {
          originalLocation: b.originalLocation || fromLocation,
          location: toLocation,
        },
      });
    }
  });

  return NextResponse.json(
    { transferId, movedCount: eligible.length },
    { status: 201 }
  );
}
