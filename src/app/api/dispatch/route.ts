import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DISPATCH_WRITE_ROLES } from "@/lib/roles";
import { isApprovedQc, shelfStatusAsOf } from "@/lib/quicklime";
import {
  computePoSupplyRows,
  getBagAllocationMaps,
  getMasterSnapshot,
} from "@/lib/quicklime-server";
import { ensureSeeded } from "@/lib/seed";

export async function GET(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    DISPATCH_WRITE_ROLES,
    "access Truck Dispatch"
  );
  if ("response" in guard) return guard.response;

  const today = new Date().toISOString().slice(0, 10);
  const shareMonth =
    request.nextUrl.searchParams.get("shareMonth") || today.slice(0, 7);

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
  const transporterShare = Array.from(transporterMap.values()).sort(
    (a, b) => b.qty - a.qty
  );

  return NextResponse.json({
    availableBags,
    openPOs,
    batches: batches.map((b) => {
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
    }),
    shareMonth,
    transporterShare,
    transporterTotalQty: approvedInMonth.reduce(
      (s, b) => s + b.packingTotalQty,
      0
    ),
    transporterTotalTrucks: approvedInMonth.length,
  });
}

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    DISPATCH_WRITE_ROLES,
    "load or record truck dispatch batches"
  );
  if ("response" in guard) return guard.response;

  const body = (await request.json()) as {
    dispatchDate?: string;
    transporterId?: string;
    vehicle?: string;
    invoice?: string;
    poId?: string;
    customer?: string;
    destination?: string;
    size?: string;
    quality?: string;
    primaryBags?: number;
    alternateSize?: string;
    alternateBags?: number;
    alternateApproval?: string;
    loadingShift?: string;
    loadedBy?: string;
    weighbridgeWeight?: number;
    bagIds?: string[];
  };

  const dispatchDate = body.dispatchDate?.trim() ?? "";
  const transporterId = body.transporterId?.trim() ?? "";
  const vehicle = body.vehicle?.trim().toUpperCase() ?? "";
  const invoice = body.invoice?.trim() ?? "";
  const poId = body.poId?.trim() ?? "";
  const size = body.size?.trim() ?? "";
  const quality = body.quality?.trim() ?? "";
  const primaryBags = Number(body.primaryBags ?? 0);
  const alternateSize = body.alternateSize?.trim() ?? "";
  const alternateBags = Number(body.alternateBags ?? 0);
  const alternateApproval = body.alternateApproval?.trim() ?? "";
  const loadingShift = body.loadingShift?.trim() ?? "";
  const loadedBy = body.loadedBy?.trim() ?? "";
  const weighbridgeWeight = Number(body.weighbridgeWeight ?? 0);
  const bagIds = Array.isArray(body.bagIds) ? body.bagIds : [];

  if (
    !dispatchDate ||
    !transporterId ||
    !vehicle ||
    !poId ||
    !size ||
    !quality ||
    !loadingShift ||
    !loadedBy ||
    !(weighbridgeWeight > 0)
  ) {
    return NextResponse.json(
      {
        error:
          "Dispatch date, transporter, truck number, PO, size, quality, shift, loaded by, and weighbridge weight are required.",
      },
      { status: 400 }
    );
  }

  const po = await prisma.purchaseOrder.findUnique({
    where: { id: poId },
    include: { customer: true },
  });
  if (!po || po.status === "Closed" || po.status === "Cancelled") {
    return NextResponse.json(
      { error: "Selected Customer PO is unavailable or closed." },
      { status: 400 }
    );
  }
  if (size !== po.size || quality !== po.quality) {
    return NextResponse.json(
      { error: "PO required size and quality must match the selected PO." },
      { status: 400 }
    );
  }

  const expected = primaryBags + alternateBags;
  if (
    !Number.isInteger(primaryBags) ||
    primaryBags < 0 ||
    !Number.isInteger(alternateBags) ||
    alternateBags < 0 ||
    expected < 1
  ) {
    return NextResponse.json(
      { error: "Invalid primary/alternate bag counts." },
      { status: 400 }
    );
  }
  if (
    alternateBags > 0 &&
    (!alternateSize || alternateSize === size || !alternateApproval)
  ) {
    return NextResponse.json(
      {
        error:
          "Mixed-size dispatch requires a distinct alternate size and approval reference.",
      },
      { status: 400 }
    );
  }
  if (bagIds.length !== expected || new Set(bagIds).size !== expected) {
    return NextResponse.json(
      { error: `Select ${expected} unique bags for this truck.` },
      { status: 400 }
    );
  }

  const [transporter, selectedBags, { allocatedByBagId }] = await Promise.all([
    prisma.transporter.findUnique({ where: { id: transporterId } }),
    prisma.bag.findMany({ where: { id: { in: bagIds } } }),
    getBagAllocationMaps(),
  ]);

  if (!transporter) {
    return NextResponse.json(
      { error: "Selected transporter not found." },
      { status: 400 }
    );
  }
  if (selectedBags.length !== expected) {
    return NextResponse.json(
      { error: "One or more selected bags no longer exist." },
      { status: 400 }
    );
  }

  const allowedSizes = new Set([size]);
  if (alternateBags > 0) allowedSizes.add(alternateSize);

  for (const b of selectedBags) {
    if (
      allocatedByBagId.has(b.id) ||
      !b.qualityApproved ||
      b.quality !== quality ||
      !allowedSizes.has(b.size)
    ) {
      return NextResponse.json(
        {
          error: `Bag ${b.barcodeNo} is unavailable or does not match required quality/size.`,
        },
        { status: 400 }
      );
    }
  }

  const pActual = selectedBags.filter((b) => b.size === size).length;
  const aActual =
    alternateBags > 0
      ? selectedBags.filter((b) => b.size === alternateSize).length
      : 0;
  if (pActual !== primaryBags || aActual !== alternateBags) {
    return NextResponse.json(
      {
        error: `Size mix mismatch: expected ${primaryBags} (${size}) + ${alternateBags} (${alternateSize || "-"}), got ${pActual} + ${aActual}.`,
      },
      { status: 400 }
    );
  }

  const packingTotalQty = selectedBags.reduce((s, b) => s + b.qty, 0);
  const weightDifference = weighbridgeWeight - packingTotalQty;
  const weightVariancePct = packingTotalQty
    ? (weightDifference / packingTotalQty) * 100
    : 0;

  const truckBatchId = `TRUCK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  const batch = await prisma.dispatchBatch.create({
    data: {
      truckBatchId,
      dispatchDate,
      transporterId: transporter.id,
      transporterName: transporter.name,
      vehicle,
      invoice,
      poId: po.id,
      poNumber: po.poNumber,
      customer: body.customer?.trim() || po.customer.name,
      destination: body.destination?.trim() || po.destination,
      poRequiredSize: size,
      quality,
      plannedPrimaryBags: primaryBags,
      alternateSize,
      plannedAlternateBags: alternateBags,
      alternateApproval,
      loadingShift,
      loadedBy,
      weighbridgeWeight,
      packingTotalQty,
      weightDifference,
      weightVariancePct,
      qcStatus: "Pending",
      items: {
        create: selectedBags.map((b) => ({
          bagId: b.id,
          barcodeNo: b.barcodeNo,
          lot: b.lot,
          qty: b.qty,
          size: b.size,
          quality: b.quality,
          packedDate: b.packedDate,
          location: b.location,
        })),
      },
    },
  });

  return NextResponse.json({ batch }, { status: 201 });
}
