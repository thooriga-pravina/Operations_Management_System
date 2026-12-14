import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { makeFinalLot, makeOpeningStockLot } from "@/lib/quicklime";
import { getBagAllocationMaps } from "@/lib/quicklime-server";
import { ensureSeeded } from "@/lib/seed";

export async function GET() {
  await ensureSeeded();
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [bags, attachments, { allocatedByBagId }] = await Promise.all([
    prisma.bag.findMany({
      orderBy: [{ packedDate: "desc" }, { barcodeNo: "asc" }],
    }),
    prisma.attachment.findMany({
      where: { kind: "quality" },
      select: { id: true, fileName: true, sizeBytes: true },
    }),
    getBagAllocationMaps(),
  ]);

  const attMap = new Map(attachments.map((a) => [a.id, a]));
  const grouped = new Map<
    string,
    {
      batchId: string;
      batchNo: string;
      approved: boolean;
      bagsCount: number;
      qty: number;
      first: (typeof bags)[number];
      attachment: { id: string; fileName: string; sizeBytes: number } | null;
    }
  >();

  for (const b of bags) {
    const key = b.batchId || b.packingLot || b.lot;
    const g = grouped.get(key);
    if (!g) {
      grouped.set(key, {
        batchId: key,
        batchNo: b.batchNo || b.packingLot || key,
        approved: b.qualityApproved,
        bagsCount: 1,
        qty: b.qty,
        first: b,
        attachment: b.qcAttachmentId
          ? attMap.get(b.qcAttachmentId) ?? null
          : null,
      });
    } else {
      g.bagsCount += 1;
      g.qty += b.qty;
      g.approved = g.approved && b.qualityApproved;
      if (!g.attachment && b.qcAttachmentId) {
        g.attachment = attMap.get(b.qcAttachmentId) ?? null;
      }
    }
  }

  const allBatches = Array.from(grouped.values());
  const pendingBatches = allBatches.filter((b) => !b.approved);
  const approvedBatches = allBatches.filter((b) => b.approved);
  const reQcAvailable = bags.filter(
    (b) => b.reQcCompletedDate && b.qualityApproved && !allocatedByBagId.has(b.id)
  );

  return NextResponse.json({
    pendingBatches,
    approvedBatches,
    reQcAvailable,
  });
}

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as {
    batchId?: string;
    qcDate?: string;
    qcBy?: string;
    qcPurity?: number | string;
    quality?: string;
    qcRemarks?: string;
    qcAttachmentId?: string | null;
  };

  const batchId = body.batchId?.trim() ?? "";
  const qcDate = body.qcDate?.trim() ?? "";
  const qcBy = body.qcBy?.trim() ?? "";
  const quality = body.quality?.trim() ?? "";
  const purity = Number(body.qcPurity);

  if (
    !batchId ||
    !qcDate ||
    !qcBy ||
    !quality ||
    !Number.isFinite(purity) ||
    purity <= 0 ||
    purity > 100
  ) {
    return NextResponse.json(
      {
        error:
          "Select a pending batch and enter QC Date, Controller, Tested Purity (0–100%), and Final Quality.",
      },
      { status: 400 }
    );
  }

  const bags = await prisma.bag.findMany({ where: { batchId } });
  if (bags.length === 0) {
    return NextResponse.json({ error: "Batch not found." }, { status: 404 });
  }

  const first = bags[0];
  const finalLot =
    first.stockSource === "OPENING_STOCK"
      ? makeOpeningStockLot(
          {
            kiln: first.kiln,
            quality,
            size: first.size,
            packedDate: first.packedDate,
          },
          first.openingGroupSequence || 1
        )
      : makeFinalLot({
          kiln: first.kiln,
          quality,
          size: first.size,
          silo: first.silo,
          packedDate: first.packedDate,
          shift: first.shift,
        });

  const isReQc = first.reQcRequired;
  const qcRemarks = body.qcRemarks?.trim() ?? "";

  await prisma.$transaction(async (tx) => {
    for (const b of bags) {
      let nextHistory: unknown[] = [];
      try {
        nextHistory = JSON.parse(b.qcHistory) as unknown[];
      } catch {
        nextHistory = [];
      }
      if (isReQc) {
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

      await tx.bag.update({
        where: { id: b.id },
        data: {
          quality,
          qualityApproved: true,
          qcPurity: purity,
          qcBy,
          qcDate,
          qcRemarks,
          qcAttachmentId: body.qcAttachmentId ?? b.qcAttachmentId,
          lot: finalLot,
          qcHistory: JSON.stringify(nextHistory),
          reQcRequired: false,
          reQcCompletedDate: isReQc ? qcDate : b.reQcCompletedDate,
          reQcCompletedBy: isReQc ? qcBy : b.reQcCompletedBy,
          reQcFinalQuality: isReQc ? quality : b.reQcFinalQuality,
          reQcFinalLot: isReQc ? finalLot : b.reQcFinalLot,
        },
      });
    }
  });

  return NextResponse.json({
    ok: true,
    finalLot,
    updatedCount: bags.length,
    isReQc,
  });
}
