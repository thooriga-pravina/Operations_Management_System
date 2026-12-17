import type { Bag } from "@/generated/prisma";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { QC_WRITE_ROLES } from "@/lib/roles";
import {
  QC_REJECTED_LABEL,
  makeFinalLot,
  makeOpeningStockLot,
  makePackingLot,
  validBagWeight,
} from "@/lib/quicklime";
import {
  getBagAllocationMaps,
  getQualityWorkbenchSnapshot,
} from "@/lib/quicklime-server";
import { isValidYmd } from "@/lib/scan-request-meta";
import { ensureSeeded } from "@/lib/seed";

export async function GET() {
  await ensureSeeded();
  const guard = await requireApiRoles(QC_WRITE_ROLES, "access Lab QC workbench");
  if ("response" in guard) return guard.response;

  const snapshot = await getQualityWorkbenchSnapshot();
  return NextResponse.json(snapshot);
}

interface QualityPostBody {
  decision?: "approve" | "reject" | "save_only";
  bagId?: string;
  batchId?: string;
  applyToBatch?: boolean;
  qty?: number | string;
  size?: string;
  location?: string;
  kiln?: string;
  silo?: string;
  expiryDate?: string;
  bagRemarks?: string;
  qcDate?: string;
  qcBy?: string;
  qcPurity?: number | string | null;
  quality?: string;
  qcRemarks?: string;
  qcAttachmentId?: string | null;
}

function parseHistory(raw: string): unknown[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    QC_WRITE_ROLES,
    "approve or reject Lab QC inspections"
  );
  if ("response" in guard) return guard.response;

  const body = (await request.json()) as QualityPostBody;
  const decision: "approve" | "reject" | "save_only" =
    body.decision === "reject"
      ? "reject"
      : body.decision === "save_only"
        ? "save_only"
        : "approve";
  const bagId = body.bagId?.trim() ?? "";
  const batchId = body.batchId?.trim() ?? "";
  const applyToBatch = decision !== "save_only" && Boolean(body.applyToBatch);
  const qcDate = body.qcDate?.trim() ?? "";
  const qcBy = body.qcBy?.trim() ?? "";
  const qualityInput = body.quality?.trim() ?? "";
  const qcRemarks = body.qcRemarks?.trim() ?? "";

  const hasPurity =
    body.qcPurity !== undefined &&
    body.qcPurity !== null &&
    String(body.qcPurity).trim() !== "";
  const parsedPurity = hasPurity ? Number(body.qcPurity) : null;

  if (decision === "save_only") {
    if (!bagId) {
      return NextResponse.json(
        { error: "Scan or select a specific bag before saving product changes." },
        { status: 400 }
      );
    }
  } else if (!qcDate || !qcBy) {
    return NextResponse.json(
      { error: "Enter QC Date and Quality Controller." },
      { status: 400 }
    );
  }

  if (
    decision !== "save_only" &&
    parsedPurity !== null &&
    (!Number.isFinite(parsedPurity) || parsedPurity <= 0 || parsedPurity > 100)
  ) {
    return NextResponse.json(
      { error: "Tested Purity CaO must be between 0 and 100%." },
      { status: 400 }
    );
  }

  if (decision === "approve") {
    if (
      !qualityInput ||
      qualityInput === "Pending QC" ||
      qualityInput === QC_REJECTED_LABEL ||
      parsedPurity === null
    ) {
      return NextResponse.json(
        {
          error:
            "Enter Tested Purity (0–100%) and Final Quality Classification to approve.",
        },
        { status: 400 }
      );
    }
  } else if (decision === "reject" && !qcRemarks) {
    return NextResponse.json(
      { error: "Enter rejection reason / lab remarks before rejecting." },
      { status: 400 }
    );
  }

  if (!bagId && !batchId) {
    return NextResponse.json(
      { error: "Scan a bag code or select a pending batch." },
      { status: 400 }
    );
  }

  const { allocatedByBagId } = await getBagAllocationMaps();

  let primaryBag: Bag | null = null;
  let targetBags: Bag[] = [];

  if (bagId) {
    primaryBag = await prisma.bag.findUnique({ where: { id: bagId } });
    if (!primaryBag) {
      return NextResponse.json({ error: "Bag not found." }, { status: 404 });
    }
    const alloc = allocatedByBagId.get(primaryBag.id);
    if (alloc) {
      return NextResponse.json(
        {
          error: `Bag ${primaryBag.barcodeNo} is already assigned to truck ${alloc.vehicle} (${alloc.qcStatus}) and cannot be altered in Lab QC.`,
        },
        { status: 409 }
      );
    }

    targetBags = [primaryBag];
    if (applyToBatch && primaryBag.batchId) {
      const siblings = await prisma.bag.findMany({
        where: {
          batchId: primaryBag.batchId,
          id: { not: primaryBag.id },
          qualityApproved: false,
          quality: { not: QC_REJECTED_LABEL },
        },
      });
      for (const s of siblings) {
        if (!allocatedByBagId.has(s.id)) targetBags.push(s);
      }
    }
  } else {
    const batchBags = await prisma.bag.findMany({
      where: {
        batchId,
        qualityApproved: false,
        quality: { not: QC_REJECTED_LABEL },
      },
      orderBy: { barcodeNo: "asc" },
    });
    targetBags = batchBags.filter((b) => !allocatedByBagId.has(b.id));
    if (targetBags.length === 0) {
      return NextResponse.json(
        { error: "No unallocated pending bags found in this batch." },
        { status: 404 }
      );
    }
  }

  // Validate editable physical specs for the scanned bag when provided.
  let editedPrimarySpecs: {
    qty: number;
    size: string;
    location: string;
    kiln: string;
    silo: string;
    expiryDate: string;
    remarks: string;
  } | null = null;

  if (primaryBag) {
    const nextQty =
      body.qty !== undefined && String(body.qty).trim() !== ""
        ? Number(body.qty)
        : primaryBag.qty;
    if (!validBagWeight(nextQty)) {
      return NextResponse.json(
        { error: "Bag weight must be between 0.600 and 1.400 MT." },
        { status: 400 }
      );
    }
    const nextExpiry =
      typeof body.expiryDate === "string"
        ? body.expiryDate.trim()
        : primaryBag.expiryDate;
    if (nextExpiry && !isValidYmd(nextExpiry)) {
      return NextResponse.json(
        { error: "Invalid expiry date format (expected YYYY-MM-DD)." },
        { status: 400 }
      );
    }
    editedPrimarySpecs = {
      qty: nextQty,
      size: body.size?.trim() || primaryBag.size,
      location: body.location?.trim() || primaryBag.location,
      kiln: body.kiln?.trim() || primaryBag.kiln,
      silo: body.silo?.trim() || primaryBag.silo,
      expiryDate: nextExpiry,
      remarks:
        typeof body.bagRemarks === "string"
          ? body.bagRemarks.trim()
          : primaryBag.remarks,
    };
  }

  let latestLot = "";
  let anyReQc = false;

  await prisma.$transaction(async (tx) => {
    for (const b of targetBags) {
      const isPrimary = primaryBag !== null && b.id === primaryBag.id;
      const effKiln = isPrimary && editedPrimarySpecs ? editedPrimarySpecs.kiln : b.kiln;
      const effSize = isPrimary && editedPrimarySpecs ? editedPrimarySpecs.size : b.size;
      const effSilo = isPrimary && editedPrimarySpecs ? editedPrimarySpecs.silo : b.silo;
      const effQty = isPrimary && editedPrimarySpecs ? editedPrimarySpecs.qty : b.qty;
      const effLocation =
        isPrimary && editedPrimarySpecs ? editedPrimarySpecs.location : b.location;
      const effExpiry =
        isPrimary && editedPrimarySpecs ? editedPrimarySpecs.expiryDate : b.expiryDate;
      const effRemarks =
        isPrimary && editedPrimarySpecs ? editedPrimarySpecs.remarks : b.remarks;

      let nextPackingLot = b.packingLot;
      if (
        isPrimary &&
        editedPrimarySpecs &&
        b.stockSource !== "OPENING_STOCK" &&
        (effKiln !== b.kiln || effSize !== b.size || effSilo !== b.silo)
      ) {
        const suffixMatch = b.packingLot.match(/-([A-Z]\d{3})$/);
        const base = makePackingLot(
          {
            kiln: effKiln,
            size: effSize,
            silo: effSilo,
            packedDate: b.packedDate,
            shift: b.shift,
          },
          1
        ).replace(/-[A-Z]\d{3}$/, "");
        nextPackingLot = suffixMatch ? `${base}-${suffixMatch[1]}` : b.packingLot;
      }

      if (decision === "save_only") {
        let updatedLot = b.lot;
        if (b.qualityApproved) {
          updatedLot =
            b.stockSource === "OPENING_STOCK"
              ? makeOpeningStockLot(
                  {
                    kiln: effKiln,
                    quality: b.quality,
                    size: effSize,
                    packedDate: b.packedDate,
                  },
                  b.openingGroupSequence || 1
                )
              : makeFinalLot({
                  kiln: effKiln,
                  quality: b.quality,
                  size: effSize,
                  silo: effSilo,
                  packedDate: b.packedDate,
                  shift: b.shift,
                });
        } else {
          updatedLot = nextPackingLot;
        }
        latestLot = updatedLot;

        await tx.bag.update({
          where: { id: b.id },
          data: {
            qty: effQty,
            size: effSize,
            location: effLocation,
            kiln: effKiln,
            silo: effSilo,
            expiryDate: effExpiry,
            remarks: effRemarks,
            packingLot: nextPackingLot,
            lot: updatedLot,
          },
        });
        continue;
      }

      const nextHistory = parseHistory(b.qcHistory);
      const wasReQc = b.reQcRequired;
      if (wasReQc) {
        anyReQc = true;
        nextHistory.push({
          quality: b.previousQuality,
          purity: b.previousQcPurity,
          qcBy: b.previousQcBy,
          qcDate: b.previousQcDate,
          qcRemarks: b.previousQcRemarks,
          rejectedAtDispatch: true,
          rejectionReason: b.reQcReason,
        });
      }

      if (decision === "approve") {
        const finalLot =
          b.stockSource === "OPENING_STOCK"
            ? makeOpeningStockLot(
                {
                  kiln: effKiln,
                  quality: qualityInput,
                  size: effSize,
                  packedDate: b.packedDate,
                },
                b.openingGroupSequence || 1
              )
            : makeFinalLot({
                kiln: effKiln,
                quality: qualityInput,
                size: effSize,
                silo: effSilo,
                packedDate: b.packedDate,
                shift: b.shift,
              });
        latestLot = finalLot;

        nextHistory.push({
          decision: "APPROVED",
          quality: qualityInput,
          purity: parsedPurity,
          qcBy,
          qcDate,
          qcRemarks,
        });

        await tx.bag.update({
          where: { id: b.id },
          data: {
            qty: effQty,
            size: effSize,
            location: effLocation,
            kiln: effKiln,
            silo: effSilo,
            expiryDate: effExpiry,
            remarks: effRemarks,
            packingLot: nextPackingLot,
            quality: qualityInput,
            qualityApproved: true,
            qcPurity: parsedPurity,
            qcBy,
            qcDate,
            qcRemarks,
            qcAttachmentId: body.qcAttachmentId ?? b.qcAttachmentId,
            lot: finalLot,
            qcHistory: JSON.stringify(nextHistory),
            reQcRequired: false,
            reQcCompletedDate: wasReQc ? qcDate : b.reQcCompletedDate,
            reQcCompletedBy: wasReQc ? qcBy : b.reQcCompletedBy,
            reQcFinalQuality: wasReQc ? qualityInput : b.reQcFinalQuality,
            reQcFinalLot: wasReQc ? finalLot : b.reQcFinalLot,
          },
        });
      } else {
        latestLot = nextPackingLot;
        nextHistory.push({
          decision: "REJECTED",
          quality: QC_REJECTED_LABEL,
          purity: parsedPurity,
          qcBy,
          qcDate,
          qcRemarks,
        });

        await tx.bag.update({
          where: { id: b.id },
          data: {
            qty: effQty,
            size: effSize,
            location: effLocation,
            kiln: effKiln,
            silo: effSilo,
            expiryDate: effExpiry,
            remarks: effRemarks,
            packingLot: nextPackingLot,
            lot: nextPackingLot,
            quality: QC_REJECTED_LABEL,
            qualityApproved: false,
            qcPurity: parsedPurity,
            qcBy,
            qcDate,
            qcRemarks,
            qcAttachmentId: body.qcAttachmentId ?? b.qcAttachmentId,
            qcHistory: JSON.stringify(nextHistory),
            reQcRequired: false,
          },
        });
      }
    }
  });

  return NextResponse.json({
    ok: true,
    decision,
    finalLot: latestLot,
    updatedCount: targetBags.length,
    bagBarcodeNo: primaryBag?.barcodeNo ?? null,
    isReQc: anyReQc,
  });
}
