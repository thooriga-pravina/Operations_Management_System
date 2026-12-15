import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { QC_WRITE_ROLES } from "@/lib/roles";
import { yymmdd } from "@/lib/quicklime";
import { ensureSeeded } from "@/lib/seed";

export async function GET() {
  await ensureSeeded();
  const guard = await requireApiRoles(QC_WRITE_ROLES, "view Gate Dispatch QC");
  if ("response" in guard) return guard.response;

  const [batches, attachments] = await Promise.all([
    prisma.dispatchBatch.findMany({
      include: { items: true },
      orderBy: [{ dispatchDate: "desc" }, { createdAt: "desc" }],
    }),
    prisma.attachment.findMany({
      where: { kind: "dispatch" },
      select: { id: true, fileName: true, sizeBytes: true },
    }),
  ]);

  const attMap = new Map(attachments.map((a) => [a.id, a]));

  const formatted = batches.map((b) => ({
    ...b,
    sizeMix: Array.from(new Set(b.items.map((it) => it.size))).join(" + "),
    bagsCount: b.items.length,
    lotsCount: new Set(b.items.map((it) => it.lot)).size,
    certificate: b.certificateAttachmentId
      ? attMap.get(b.certificateAttachmentId) ?? null
      : null,
  }));

  return NextResponse.json({
    pending: formatted.filter((b) => b.qcStatus === "Pending"),
    history: formatted.filter((b) => b.qcStatus !== "Pending"),
  });
}

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    QC_WRITE_ROLES,
    "approve or reject truck Gate Dispatch QC"
  );
  if ("response" in guard) return guard.response;

  const body = (await request.json()) as {
    batchId?: string;
    decision?: "Approved" | "Rejected";
    qcDate?: string;
    qcBy?: string;
    remarks?: string;
    certificateAttachmentId?: string | null;
  };

  const batchId = body.batchId?.trim() ?? "";
  const decision = body.decision === "Rejected" ? "Rejected" : "Approved";
  const qcDate = body.qcDate?.trim() ?? "";
  const qcBy = body.qcBy?.trim() ?? "";
  const remarks = body.remarks?.trim() ?? "";

  if (!batchId || !qcDate || !qcBy) {
    return NextResponse.json(
      { error: "QC Date and Quality Controller are required." },
      { status: 400 }
    );
  }
  if (decision === "Rejected" && !remarks) {
    return NextResponse.json(
      { error: "Enter the quality rejection reason in QC Remarks." },
      { status: 400 }
    );
  }

  const batch = await prisma.dispatchBatch.findUnique({
    where: { id: batchId },
    include: { items: { include: { bag: true } } },
  });
  if (!batch) {
    return NextResponse.json(
      { error: "Dispatch batch not found." },
      { status: 404 }
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.dispatchBatch.update({
      where: { id: batch.id },
      data: {
        qcStatus: decision,
        dispatchQcDate: qcDate,
        dispatchQcBy: qcBy,
        dispatchQcRemarks: remarks,
        certificateAttachmentId:
          body.certificateAttachmentId ?? batch.certificateAttachmentId,
      },
    });

    if (decision === "Rejected") {
      const reBatchId = `REQC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const reLot = `RE-QC-${batch.vehicle || "TRUCK"}-${yymmdd(qcDate)}`;

      for (const item of batch.items) {
        const b = item.bag;
        await tx.bag.update({
          where: { id: b.id },
          data: {
            previousQuality: b.quality,
            previousQcPurity: b.qcPurity,
            previousQcBy: b.qcBy,
            previousQcDate: b.qcDate,
            previousQcRemarks: b.qcRemarks,
            reQcRequired: true,
            reQcReason: remarks,
            reQcSourceVehicle: batch.vehicle,
            reQcSourceInvoice: batch.invoice,
            reQcRequestedDate: qcDate,
            reQcRequestedBy: qcBy,
            batchId: reBatchId,
            batchNo: reLot,
            packingLot: reLot,
            lot: reLot,
            quality: "Pending QC",
            qualityApproved: false,
            qcPurity: null,
            qcBy: "",
            qcDate: "",
            qcRemarks: "",
          },
        });
      }
    }
  });

  return NextResponse.json({ ok: true, decision });
}
