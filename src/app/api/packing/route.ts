import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PACKING_WRITE_ROLES } from "@/lib/roles";
import {
  makePackingBatchNo,
  makePackingLot,
  normalizeBarcode,
  validBagWeight,
} from "@/lib/quicklime";
import { getBagAllocationMaps } from "@/lib/quicklime-server";
import { isValidYmd } from "@/lib/scan-request-meta";
import { ensureSeeded } from "@/lib/seed";

export async function GET(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(PACKING_WRITE_ROLES, "view packing batches");
  if ("response" in guard) return guard.response;

  const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase() ?? "";
  const [bags, { allocatedByBagId, approvedByBagId }, unusedTokens] =
    await Promise.all([
      prisma.bag.findMany({
        where: { stockSource: "NORMAL" },
        orderBy: { createdAt: "desc" },
        take: 250,
      }),
      getBagAllocationMaps(),
      prisma.barcodeToken.findMany({
        where: { status: "UNUSED" },
        orderBy: { ordinal: "asc" },
        take: 200,
      }),
    ]);

  const rows = bags
    .map((b) => ({
      ...b,
      dispatchStatus: approvedByBagId.has(b.id)
        ? "DISPATCHED"
        : allocatedByBagId.has(b.id)
          ? "PENDING DISPATCH QC"
          : "AVAILABLE",
    }))
    .filter((b) =>
      !q
        ? true
        : [b.barcodeNo, b.batchNo, b.lot, b.packingLot, b.size, b.location]
            .join(" ")
            .toLowerCase()
            .includes(q)
    );

  return NextResponse.json({ bags: rows, unusedTokens });
}

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(PACKING_WRITE_ROLES, "record packed bags");
  if ("response" in guard) return guard.response;
  const { user } = guard;

  const body = (await request.json()) as {
    common?: {
      packedDate?: string;
      expiryDate?: string;
      shift?: string;
      kiln?: string;
      screen?: string;
      size?: string;
      silo?: string;
      location?: string;
      packedBy?: string;
      remarks?: string;
    };
    rows?: Array<{ barcodeNo?: string; qty?: number | string }>;
  };

  const c = body.common ?? {};
  const packedDate = c.packedDate?.trim() ?? "";
  const expiryDate = c.expiryDate?.trim() ?? "";
  if (expiryDate && !isValidYmd(expiryDate)) {
    return NextResponse.json(
      { ok: false, error: "Invalid expiry date format (expected YYYY-MM-DD)." },
      { status: 400 }
    );
  }
  const shift = c.shift?.trim() ?? "";
  const kiln = c.kiln?.trim() ?? "";
  const screen = c.screen?.trim() ?? "";
  const size = c.size?.trim() ?? "";
  const silo = c.silo?.trim() ?? "";
  const location = c.location?.trim() ?? "";
  const packedBy = c.packedBy?.trim() ?? "";
  const remarks = c.remarks?.trim() ?? "";

  if (
    !packedDate ||
    !shift ||
    !kiln ||
    !screen ||
    !size ||
    !silo ||
    !location ||
    !packedBy
  ) {
    return NextResponse.json(
      { error: "All common packing details (including Packed By) are required." },
      { status: 400 }
    );
  }

  const rawRows = Array.isArray(body.rows) ? body.rows : [];
  if (rawRows.length < 1 || rawRows.length > 200) {
    return NextResponse.json(
      { error: "Enter between 1 and 200 packing bag rows." },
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
          "Every row needs a valid barcode and bag weight between 0.600 and 1.400 MT.",
      },
      { status: 400 }
    );
  }

  const uniqueBarcodes = new Set(normalizedRows.map((r) => r.barcodeNo));
  if (uniqueBarcodes.size !== normalizedRows.length) {
    return NextResponse.json(
      { error: "Duplicate barcodes are not allowed in the same batch." },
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
        {
          error: `Barcode ${r.barcodeNo} is not available as an UNUSED pre-generated barcode.`,
        },
        { status: 400 }
      );
    }
  }

  const existingDayBatches = await prisma.bag.findMany({
    where: {
      packedDate,
      batchNo: { startsWith: "PB-" },
    },
    select: { batchNo: true },
    distinct: ["batchNo"],
  });

  const seq = existingDayBatches.length + 1;
  const batchId = `BATCH-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const batchNo = makePackingBatchNo({ packedDate, kiln, shift }, seq);
  const packingLot = makePackingLot(
    { kiln, size, silo, packedDate, shift },
    seq
  );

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
          stockSource: "NORMAL",
          batchId,
          batchNo,
          packedDate,
          manufacturingDate: packedDate,
          expiryDate,
          shift,
          kiln,
          screen,
          size,
          silo,
          qty: Number(r.qty.toFixed(3)),
          location,
          originalLocation: location,
          packedBy,
          remarks,
          packingLot,
          lot: packingLot,
          quality: "Pending QC",
          qualityApproved: false,
          publicViewMode: "inherit",
          publicImageId: null,
          createdById: user.id,
        },
      });
    }
  });

  return NextResponse.json(
    {
      batchId,
      batchNo,
      packingLot,
      count: normalizedRows.length,
    },
    { status: 201 }
  );
}
