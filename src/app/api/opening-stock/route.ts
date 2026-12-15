import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PACKING_WRITE_ROLES } from "@/lib/roles";
import {
  makeOpeningGroupNo,
  makeOpeningStockLot,
  normalizeBarcode,
  validBagWeight,
  yymmdd,
} from "@/lib/quicklime";
import {
  getBagAllocationMaps,
  getMasterSnapshot,
} from "@/lib/quicklime-server";
import { ensureSeeded } from "@/lib/seed";

export async function GET() {
  await ensureSeeded();
  const guard = await requireApiRoles(PACKING_WRITE_ROLES, "view opening stock");
  if ("response" in guard) return guard.response;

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
      firstBagId: string;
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
        firstBagId: b.id,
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

  return NextResponse.json({
    closed: master.openingMigrationClosed,
    groups: Array.from(groupsMap.values()),
    unusedTokens,
    stats: {
      totalBags: bags.length,
      totalQty: bags.reduce((s, b) => s + b.qty, 0),
      availableBags: bags.filter((b) => !allocatedByBagId.has(b.id)).length,
      availableQty: bags
        .filter((b) => !allocatedByBagId.has(b.id))
        .reduce((s, b) => s + b.qty, 0),
    },
  });
}

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    PACKING_WRITE_ROLES,
    "record opening stock"
  );
  if ("response" in guard) return guard.response;
  const { user } = guard;

  const master = await getMasterSnapshot();
  if (master.openingMigrationClosed) {
    return NextResponse.json(
      { error: "Opening Stock Migration is closed. Reopen it first." },
      { status: 400 }
    );
  }

  const body = (await request.json()) as {
    common?: {
      openingStockAsOf?: string;
      manufacturingDate?: string;
      kiln?: string;
      screen?: string;
      size?: string;
      silo?: string;
      location?: string;
      existingLot?: string;
      remarks?: string;
      weightMethod?: "AVERAGE" | "INDIVIDUAL";
      qcMode?: "APPROVED" | "PENDING";
      quality?: string;
      purity?: number | string;
      qcDate?: string;
      qcBy?: string;
    };
    rows?: Array<{ barcodeNo?: string; qty?: number | string }>;
  };

  const c = body.common ?? {};
  const asOf = c.openingStockAsOf?.trim() ?? "";
  const mfgDate = c.manufacturingDate?.trim() ?? "";
  const size = c.size?.trim() ?? "";
  const location = c.location?.trim() ?? "";

  if (!asOf || !mfgDate || !size || !location) {
    return NextResponse.json(
      {
        error:
          "Opening Stock As On Date, Original Manufacturing Date, Size, and Storage Location are required.",
      },
      { status: 400 }
    );
  }
  if (mfgDate > asOf) {
    return NextResponse.json(
      {
        error:
          "Original Manufacturing Date cannot be later than Opening Stock As On Date.",
      },
      { status: 400 }
    );
  }

  const directApproved = c.qcMode !== "PENDING";
  const quality = c.quality?.trim() ?? "";
  if (directApproved && !quality) {
    return NextResponse.json(
      { error: "Select High Purity or Low Purity for QC-approved opening stock." },
      { status: 400 }
    );
  }

  const rawRows = Array.isArray(body.rows) ? body.rows : [];
  if (rawRows.length < 1 || rawRows.length > 500) {
    return NextResponse.json(
      { error: "Opening stock group must contain 1–500 bags." },
      { status: 400 }
    );
  }

  const normalizedRows = rawRows.map((r) => ({
    barcodeNo: normalizeBarcode(r.barcodeNo),
    qty: Number(r.qty),
  }));
  if (normalizedRows.some((r) => !r.barcodeNo || !validBagWeight(r.qty))) {
    return NextResponse.json(
      {
        error:
          "Every row requires a valid barcode and bag weight from 0.600 to 1.400 MT.",
      },
      { status: 400 }
    );
  }

  const uniqueBarcodes = new Set(normalizedRows.map((r) => r.barcodeNo));
  if (uniqueBarcodes.size !== normalizedRows.length) {
    return NextResponse.json(
      { error: "Duplicate barcodes exist in the opening-stock rows." },
      { status: 400 }
    );
  }

  const tokens = await prisma.barcodeToken.findMany({
    where: { barcodeNo: { in: Array.from(uniqueBarcodes) } },
  });
  const tokenMap = new Map(tokens.map((t) => [t.barcodeNo, t]));
  for (const r of normalizedRows) {
    const tok = tokenMap.get(r.barcodeNo);
    if (!tok || tok.status !== "UNUSED") {
      return NextResponse.json(
        { error: `Barcode ${r.barcodeNo} is not UNUSED in Barcode Management.` },
        { status: 400 }
      );
    }
  }

  const maxSeqRow = await prisma.bag.aggregate({
    where: { stockSource: "OPENING_STOCK", openingStockAsOf: asOf },
    _max: { openingGroupSequence: true },
  });
  const seq = (maxSeqRow._max.openingGroupSequence ?? 0) + 1;
  const groupNo = makeOpeningGroupNo(asOf, seq);
  const groupId = `OSGROUP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  const kiln = c.kiln?.trim() || "Opening Stock";
  const screen = c.screen?.trim() || "Opening Stock";
  const silo = c.silo?.trim() || "Opening Stock";
  const generatedLot = directApproved
    ? makeOpeningStockLot({ kiln, size, quality, packedDate: mfgDate }, seq)
    : `OS-PENDING-${size.replace(/\s+/g, "")}-${yymmdd(mfgDate)}-B${String(seq).padStart(3, "0")}`;
  const lot = c.existingLot?.trim() || generatedLot;

  const purityNum =
    c.purity !== undefined && String(c.purity).trim() !== ""
      ? Number(c.purity)
      : null;

  await prisma.$transaction(async (tx) => {
    for (const r of normalizedRows) {
      const tok = tokenMap.get(r.barcodeNo)!;
      await tx.barcodeToken.update({
        where: { id: tok.id },
        data: { status: "USED", usedAt: new Date() },
      });
      await tx.bag.create({
        data: {
          barcodeNo: r.barcodeNo,
          qrToken: tok.qrToken,
          stockSource: "OPENING_STOCK",
          openingGroupId: groupId,
          openingGroupSequence: seq,
          openingGroupNo: groupNo,
          openingStockAsOf: asOf,
          originalLegacyLot: c.existingLot?.trim() ?? "",
          weightBasis:
            c.weightMethod === "AVERAGE"
              ? "ESTIMATED_AVERAGE"
              : "ACTUAL_INDIVIDUAL",
          batchId: groupId,
          batchNo: groupNo,
          packedDate: mfgDate,
          manufacturingDate: mfgDate,
          shift: "OS",
          kiln,
          screen,
          size,
          silo,
          qty: Number(r.qty.toFixed(3)),
          location,
          originalLocation: location,
          packedBy: "Opening Stock Migration",
          remarks: c.remarks?.trim() ?? "",
          packingLot: lot,
          lot,
          quality: directApproved ? quality : "Pending QC",
          qualityApproved: directApproved,
          qcPurity: directApproved ? purityNum : null,
          qcBy: directApproved ? c.qcBy?.trim() ?? "" : "",
          qcDate: directApproved ? c.qcDate?.trim() ?? "" : "",
          qcRemarks: directApproved ? "Opening stock migration" : "",
          publicViewMode: "inherit",
          publicImageId: null,
          createdById: user.id,
        },
      });
    }
  });

  return NextResponse.json(
    { groupId, groupNo, count: normalizedRows.length },
    { status: 201 }
  );
}

export async function DELETE(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    PACKING_WRITE_ROLES,
    "delete opening stock groups"
  );
  if ("response" in guard) return guard.response;

  const groupId = request.nextUrl.searchParams.get("groupId")?.trim();
  if (!groupId) {
    return NextResponse.json({ error: "groupId required" }, { status: 400 });
  }

  const bags = await prisma.bag.findMany({
    where: {
      stockSource: "OPENING_STOCK",
      OR: [{ openingGroupId: groupId }, { batchId: groupId }],
    },
    include: { dispatchItems: true },
  });

  if (bags.length === 0) {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }
  if (bags.some((b) => b.dispatchItems.length > 0)) {
    return NextResponse.json(
      {
        error:
          "Opening-stock group already has allocated/dispatched bags and cannot be deleted.",
      },
      { status: 400 }
    );
  }

  const barcodes = bags.map((b) => b.barcodeNo);
  await prisma.$transaction([
    prisma.bag.deleteMany({
      where: { id: { in: bags.map((b) => b.id) } },
    }),
    prisma.barcodeToken.updateMany({
      where: { barcodeNo: { in: barcodes } },
      data: { status: "UNUSED", usedAt: null },
    }),
  ]);

  return NextResponse.json({ ok: true });
}
