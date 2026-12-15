import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { generateQrToken } from "@/lib/codes";
import { prisma } from "@/lib/prisma";
import { PACKING_WRITE_ROLES } from "@/lib/roles";
import {
  QC_REJECTED_LABEL,
  barcodeFromOrdinal,
  makeFinalLot,
  makeOpeningStockLot,
  makePackingLot,
  normalizeBarcode,
  sanitizePublicFields,
  validBagWeight,
} from "@/lib/quicklime";
import {
  getBagAllocationMaps,
  getBagFullTraceability,
  getMasterSnapshot,
} from "@/lib/quicklime-server";
import { isValidYmd } from "@/lib/scan-request-meta";
import { ensureSeeded } from "@/lib/seed";

export async function GET(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    PACKING_WRITE_ROLES,
    "view barcode & QR studio"
  );
  if ("response" in guard) return guard.response;

  const lookup = request.nextUrl.searchParams.get("q")?.trim();
  if (lookup) {
    const norm = normalizeBarcode(lookup);
    const token = await prisma.barcodeToken.findFirst({
      where: {
        OR: [{ barcodeNo: norm || lookup }, { qrToken: lookup }],
      },
    });
    const bag = await prisma.bag.findFirst({
      where: {
        OR: [{ barcodeNo: norm || lookup }, { qrToken: lookup }],
      },
      select: { id: true },
    });
    const trace = bag ? await getBagFullTraceability(bag.id) : null;
    return NextResponse.json({ token, bag: trace });
  }

  const [master, tokens, bags, { allocatedByBagId, approvedByBagId }] =
    await Promise.all([
      getMasterSnapshot(),
      prisma.barcodeToken.findMany({
        orderBy: { ordinal: "asc" },
      }),
      prisma.bag.findMany({
        orderBy: { createdAt: "desc" },
        take: 150,
        select: {
          id: true,
          barcodeNo: true,
          qrToken: true,
          size: true,
          qty: true,
          lot: true,
          quality: true,
          qualityApproved: true,
          qcPurity: true,
          publicViewMode: true,
          publicImageId: true,
          publicRedirectUrl: true,
          publicNote: true,
          stealthMode: true,
          isActive: true,
          packedDate: true,
          expiryDate: true,
        },
      }),
      getBagAllocationMaps(),
    ]);

  const counts = {
    total: tokens.length,
    unused: tokens.filter((t) => t.status === "UNUSED").length,
    used: tokens.filter((t) => t.status === "USED").length,
    damaged: tokens.filter((t) => t.status === "DAMAGED").length,
    cancelled: tokens.filter((t) => t.status === "CANCELLED").length,
  };

  return NextResponse.json({
    counts,
    unusedTokens: tokens.filter((t) => t.status === "UNUSED").slice(0, 120),
    exceptionTokens: tokens
      .filter((t) => t.status === "DAMAGED" || t.status === "CANCELLED")
      .slice(-50)
      .reverse(),
    recentBags: bags.map((b) => ({
      ...b,
      dispatchStatus: approvedByBagId.has(b.id)
        ? "DISPATCHED"
        : allocatedByBagId.has(b.id)
          ? "PENDING DISPATCH QC"
          : "AVAILABLE",
    })),
    publicImages: master.publicImages.map(({ id, label, isBuiltIn }) => ({
      id,
      label,
      isBuiltIn,
    })),
    masterDefaults: {
      defaultPublicViewMode: master.defaultPublicViewMode,
      defaultPublicImageId: master.defaultPublicImageId,
      defaultPublicRedirectUrl: master.defaultPublicRedirectUrl,
      publicBrandTitle: master.publicBrandTitle,
      publicFooterNote: master.publicFooterNote,
      publicVisibleFields: master.publicVisibleFields,
    },
  });
}

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    PACKING_WRITE_ROLES,
    "generate barcode stickers"
  );
  if ("response" in guard) return guard.response;

  const body = (await request.json()) as { count?: number };
  const count = Number(body.count ?? 0);
  if (!Number.isInteger(count) || count < 1 || count > 200) {
    return NextResponse.json(
      { error: "Enter a sticker count between 1 and 200." },
      { status: 400 }
    );
  }

  const maxRow = await prisma.barcodeToken.aggregate({
    _max: { ordinal: true },
  });
  const startOrdinal = (maxRow._max.ordinal ?? 0) + 1;

  const created = [];
  for (let i = 0; i < count; i++) {
    const ordinal = startOrdinal + i;
    const barcodeNo = barcodeFromOrdinal(ordinal);
    if (!barcodeNo) {
      return NextResponse.json(
        { error: "Barcode sequence exhausted after Z9999." },
        { status: 400 }
      );
    }
    created.push({
      barcodeNo,
      ordinal,
      qrToken: generateQrToken(),
      status: "UNUSED",
    });
  }

  await prisma.barcodeToken.createMany({ data: created });

  return NextResponse.json({ created }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    PACKING_WRITE_ROLES,
    "update stickers or bag labels"
  );
  if ("response" in guard) return guard.response;

  const body = (await request.json()) as {
    action?:
      | "markException"
      | "restoreUnused"
      | "updateBagPublicView"
      | "bulkUpdatePublicView"
      | "updateBagInternal";
    barcodeNo?: string;
    status?: "DAMAGED" | "CANCELLED";
    remarks?: string;
    bagId?: string;
    bagIds?: string[];
    publicViewMode?: string;
    publicImageId?: string | null;
    publicRedirectUrl?: string;
    publicVisibleFields?: string[] | null;
    publicNote?: string;
    stealthMode?: boolean;
    isActive?: boolean;
    qty?: number | string;
    size?: string;
    kiln?: string;
    screen?: string;
    silo?: string;
    shift?: string;
    location?: string;
    packedDate?: string;
    manufacturingDate?: string;
    expiryDate?: string;
    packedBy?: string;
    quality?: string;
    qcPurity?: number | string | null;
    qcBy?: string;
    qcDate?: string;
    qcRemarks?: string;
  };

  const validModes = [
    "inherit",
    "customer_card",
    "image_only",
    "image_and_card",
    "redirect",
  ];

  if (
    body.action === "bulkUpdatePublicView" &&
    Array.isArray(body.bagIds) &&
    body.bagIds.length > 0
  ) {
    const mode =
      body.publicViewMode && validModes.includes(body.publicViewMode)
        ? body.publicViewMode
        : undefined;
    const result = await prisma.bag.updateMany({
      where: { id: { in: body.bagIds } },
      data: {
        ...(mode ? { publicViewMode: mode } : {}),
        ...(body.publicImageId !== undefined
          ? { publicImageId: body.publicImageId || null }
          : {}),
        ...(typeof body.publicRedirectUrl === "string"
          ? { publicRedirectUrl: body.publicRedirectUrl.trim() }
          : {}),
        ...(typeof body.isActive === "boolean"
          ? { isActive: body.isActive }
          : {}),
      },
    });
    return NextResponse.json({ updatedCount: result.count });
  }

  if (body.action === "updateBagPublicView" && body.bagId) {
    const mode =
      body.publicViewMode && validModes.includes(body.publicViewMode)
        ? body.publicViewMode
        : undefined;
    let nextVisibleFields: string | undefined;
    if (body.publicVisibleFields === null) {
      nextVisibleFields = "";
    } else if (body.publicVisibleFields !== undefined) {
      const cleaned = sanitizePublicFields(body.publicVisibleFields);
      if (cleaned) nextVisibleFields = JSON.stringify(cleaned);
    }

    const updated = await prisma.bag.update({
      where: { id: body.bagId },
      data: {
        ...(mode ? { publicViewMode: mode } : {}),
        ...(body.publicImageId !== undefined
          ? { publicImageId: body.publicImageId || null }
          : {}),
        ...(typeof body.publicRedirectUrl === "string"
          ? { publicRedirectUrl: body.publicRedirectUrl.trim() }
          : {}),
        ...(nextVisibleFields !== undefined
          ? { publicVisibleFields: nextVisibleFields }
          : {}),
        ...(typeof body.publicNote === "string"
          ? { publicNote: body.publicNote.trim().slice(0, 280) }
          : {}),
        ...(typeof body.stealthMode === "boolean"
          ? { stealthMode: body.stealthMode }
          : {}),
        ...(typeof body.isActive === "boolean"
          ? { isActive: body.isActive }
          : {}),
      },
    });
    const trace = await getBagFullTraceability(updated.id);
    return NextResponse.json({ bag: trace });
  }

  if (body.action === "updateBagInternal" && body.bagId) {
    const bag = await prisma.bag.findUnique({ where: { id: body.bagId } });
    if (!bag) {
      return NextResponse.json({ error: "Bag not found." }, { status: 404 });
    }

    const { allocatedByBagId } = await getBagAllocationMaps();
    const isAllocated = allocatedByBagId.has(bag.id);

    const nextQty =
      body.qty !== undefined ? Number(body.qty) : Number(bag.qty);
    if (!validBagWeight(nextQty)) {
      return NextResponse.json(
        { error: "Bag weight must be between 0.600 and 1.400 MT." },
        { status: 400 }
      );
    }

    const nextSize = body.size?.trim() || bag.size;
    const nextQuality = body.quality?.trim() || bag.quality;
    const nextPurity =
      body.qcPurity === null || body.qcPurity === ""
        ? null
        : body.qcPurity !== undefined
          ? Number(body.qcPurity)
          : bag.qcPurity;
    if (
      nextPurity !== null &&
      (!Number.isFinite(nextPurity) || nextPurity <= 0 || nextPurity > 100)
    ) {
      return NextResponse.json(
        { error: "Tested purity must be between 0 and 100%." },
        { status: 400 }
      );
    }

    if (
      isAllocated &&
      (Math.abs(nextQty - bag.qty) > 0.0001 ||
        nextSize !== bag.size ||
        nextQuality !== bag.quality)
    ) {
      return NextResponse.json(
        {
          error:
            "Weight, Size, and Quality Grade are locked because this bag is assigned to a truck dispatch.",
        },
        { status: 400 }
      );
    }

    const nextKiln = body.kiln?.trim() || bag.kiln;
    const nextScreen = body.screen?.trim() || bag.screen;
    const nextSilo = body.silo?.trim() || bag.silo;
    const nextShift = body.shift?.trim() || bag.shift;
    const nextLocation = body.location?.trim() || bag.location;
    const nextPackedDate = body.packedDate?.trim() || bag.packedDate;
    const nextMfgDate =
      body.manufacturingDate?.trim() || nextPackedDate || bag.manufacturingDate;
    const rawExpiry =
      typeof body.expiryDate === "string"
        ? body.expiryDate.trim()
        : bag.expiryDate;
    if (rawExpiry && !isValidYmd(rawExpiry)) {
      return NextResponse.json(
        { error: "Expiry Date must be in YYYY-MM-DD format." },
        { status: 400 }
      );
    }
    const nextExpiryDate = rawExpiry;
    const nextPackedBy = body.packedBy?.trim() || bag.packedBy;
    const nextRemarks =
      typeof body.remarks === "string" ? body.remarks.trim() : bag.remarks;
    const nextApproved =
      nextQuality !== "Pending QC" && nextQuality !== QC_REJECTED_LABEL;
    const nextQcBy =
      typeof body.qcBy === "string" ? body.qcBy.trim() : bag.qcBy;
    const nextQcDate =
      typeof body.qcDate === "string" ? body.qcDate.trim() : bag.qcDate;
    const nextQcRemarks =
      typeof body.qcRemarks === "string"
        ? body.qcRemarks.trim()
        : bag.qcRemarks;

    let nextPackingLot = bag.packingLot;
    let nextLot = bag.lot;
    if (!isAllocated) {
      if (bag.stockSource === "OPENING_STOCK") {
        nextLot = makeOpeningStockLot(
          {
            kiln: nextKiln,
            quality: nextApproved ? nextQuality : "Pending QC",
            size: nextSize,
            packedDate: nextPackedDate,
          },
          bag.openingGroupSequence || 1
        );
        nextPackingLot = nextLot;
      } else {
        const seqMatch = bag.packingLot.match(/-([A-Z]\d{3})$/);
        const seq = seqMatch ? undefined : 1;
        if (seq) {
          nextPackingLot = makePackingLot(
            {
              kiln: nextKiln,
              size: nextSize,
              silo: nextSilo,
              packedDate: nextPackedDate,
              shift: nextShift,
            },
            seq
          );
        } else {
          const base = makePackingLot(
            {
              kiln: nextKiln,
              size: nextSize,
              silo: nextSilo,
              packedDate: nextPackedDate,
              shift: nextShift,
            },
            1
          ).replace(/-[A-Z]\d{3}$/, "");
          nextPackingLot = `${base}-${seqMatch![1]}`;
        }
        nextLot = nextApproved
          ? makeFinalLot({
              kiln: nextKiln,
              quality: nextQuality,
              size: nextSize,
              silo: nextSilo,
              packedDate: nextPackedDate,
              shift: nextShift,
            })
          : nextPackingLot;
      }
    }

    await prisma.bag.update({
      where: { id: bag.id },
      data: {
        ...(isAllocated
          ? {}
          : {
              qty: Number(nextQty.toFixed(3)),
              size: nextSize,
              kiln: nextKiln,
              screen: nextScreen,
              silo: nextSilo,
              shift: nextShift,
              packedDate: nextPackedDate,
              manufacturingDate: nextMfgDate,
              expiryDate: nextExpiryDate,
              quality: nextQuality,
              qualityApproved: nextApproved,
              qcPurity: nextApproved ? nextPurity : null,
              packingLot: nextPackingLot,
              lot: nextLot,
            }),
        location: nextLocation,
        packedBy: nextPackedBy,
        remarks: nextRemarks,
        qcBy: nextQcBy,
        qcDate: nextQcDate,
        qcRemarks: nextQcRemarks,
      },
    });

    const trace = await getBagFullTraceability(bag.id);
    return NextResponse.json({ bag: trace });
  }

  const norm = normalizeBarcode(body.barcodeNo);
  if (!norm) {
    return NextResponse.json(
      { error: "Enter a valid barcode number (e.g. 00001 or A0001)." },
      { status: 400 }
    );
  }

  const token = await prisma.barcodeToken.findUnique({
    where: { barcodeNo: norm },
  });
  if (!token) {
    return NextResponse.json(
      { error: `Barcode ${norm} has not been pre-generated.` },
      { status: 404 }
    );
  }
  if (token.status === "USED") {
    return NextResponse.json(
      { error: `Barcode ${norm} is already attached to a packed bag.` },
      { status: 400 }
    );
  }

  if (body.action === "restoreUnused") {
    const updated = await prisma.barcodeToken.update({
      where: { id: token.id },
      data: { status: "UNUSED", exceptionRemarks: "" },
    });
    return NextResponse.json({ token: updated });
  }

  const nextStatus =
    body.status === "DAMAGED" || body.status === "CANCELLED"
      ? body.status
      : "CANCELLED";
  const updated = await prisma.barcodeToken.update({
    where: { id: token.id },
    data: {
      status: nextStatus,
      exceptionRemarks: body.remarks?.trim() ?? "",
    },
  });
  return NextResponse.json({ token: updated });
}
