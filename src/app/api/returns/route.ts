import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { RETURNS_READ_ROLES, RETURNS_WRITE_ROLES } from "@/lib/roles";
import { ensureSeeded } from "@/lib/seed";

export async function GET() {
  await ensureSeeded();
  const guard = await requireApiRoles(
    RETURNS_READ_ROLES,
    "view Customer Returns"
  );
  if ("response" in guard) return guard.response;

  const [approvedBatches, returns, openPOs, attachments] = await Promise.all([
    prisma.dispatchBatch.findMany({
      where: { qcStatus: "Approved" },
      include: { items: true, customerReturns: true },
      orderBy: { dispatchDate: "desc" },
    }),
    prisma.customerReturn.findMany({
      orderBy: [{ returnDate: "desc" }, { createdAt: "desc" }],
    }),
    prisma.purchaseOrder.findMany({
      where: { status: { notIn: ["Cancelled", "Closed"] } },
      include: { customer: true },
      orderBy: { poDate: "desc" },
    }),
    prisma.attachment.findMany({
      where: { kind: "return" },
      select: { id: true, fileName: true, sizeBytes: true },
    }),
  ]);

  const attMap = new Map(attachments.map((a) => [a.id, a]));

  const eligibleDispatches = approvedBatches
    .filter((b) => b.customerReturns.length === 0)
    .map((b) => ({
      id: b.id,
      dispatchDate: b.dispatchDate,
      vehicle: b.vehicle,
      invoice: b.invoice,
      customer: b.customer,
      poId: b.poId,
      poNumber: b.poNumber,
      qty: b.items.reduce((s, it) => s + it.qty, 0),
      bagsCount: b.items.length,
    }));

  return NextResponse.json({
    eligibleDispatches,
    returns: returns.map((r) => ({
      ...r,
      certificate: r.certificateAttachmentId
        ? attMap.get(r.certificateAttachmentId) ?? null
        : null,
    })),
    openPOs: openPOs.map((p) => ({
      id: p.id,
      poNumber: p.poNumber,
      customerName: p.customer.name,
      destination: p.destination || p.customer.destination,
      qty: p.qty,
    })),
  });
}

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    RETURNS_WRITE_ROLES,
    "process Customer Returns or Return Re-QC"
  );
  if ("response" in guard) return guard.response;

  const body = (await request.json()) as {
    dispatchBatchId?: string;
    rejectedDate?: string;
    returnDate?: string;
    returnVehicle?: string;
    rejectionReason?: string;
    customerQualityResult?: string;
    returnWeighbridgeWeight?: number;
    qcDate?: string;
    qcBy?: string;
    purity?: number;
    finalQuality?: string;
    qcRemarks?: string;
    disposition?: string;
    storageLocation?: string;
    newPoId?: string;
    newInvoice?: string;
    newDestination?: string;
    handledBy?: string;
    remarks?: string;
    certificateAttachmentId?: string | null;
  };

  const dispatchBatchId = body.dispatchBatchId?.trim() ?? "";
  const rejectedDate = body.rejectedDate?.trim() ?? "";
  const returnDate = body.returnDate?.trim() ?? "";
  const returnVehicle = body.returnVehicle?.trim().toUpperCase() ?? "";
  const rejectionReason = body.rejectionReason?.trim() ?? "";
  const qcDate = body.qcDate?.trim() ?? "";
  const qcBy = body.qcBy?.trim() ?? "";
  const purity = Number(body.purity);
  const finalQuality = body.finalQuality?.trim() ?? "";
  const disposition = body.disposition?.trim() ?? "";
  const returnWeight = Number(body.returnWeighbridgeWeight ?? 0);

  if (
    !dispatchBatchId ||
    !rejectedDate ||
    !returnDate ||
    !returnVehicle ||
    !rejectionReason ||
    !qcDate ||
    !qcBy ||
    !finalQuality ||
    !disposition ||
    !(returnWeight > 0) ||
    !Number.isFinite(purity)
  ) {
    return NextResponse.json(
      { error: "Complete all return, Re-QC, and disposition fields." },
      { status: 400 }
    );
  }

  const batch = await prisma.dispatchBatch.findUnique({
    where: { id: dispatchBatchId },
    include: { items: { include: { bag: true } }, customerReturns: true },
  });
  if (!batch || batch.qcStatus !== "Approved") {
    return NextResponse.json(
      { error: "Original approved dispatch batch not found." },
      { status: 404 }
    );
  }
  if (batch.customerReturns.length > 0) {
    return NextResponse.json(
      { error: "A return record already exists for this dispatch." },
      { status: 409 }
    );
  }

  const storageLocation = body.storageLocation?.trim() ?? "";
  const newPoId = body.newPoId?.trim() ?? "";
  const newInvoice = body.newInvoice?.trim() ?? "";

  if (disposition === "Unload to Plant Storage" && !storageLocation) {
    return NextResponse.json(
      { error: "Select the plant storage location for unloaded bags." },
      { status: 400 }
    );
  }
  if (
    disposition === "Divert to Another Customer" &&
    (!newPoId || !newInvoice)
  ) {
    return NextResponse.json(
      { error: "Select the new Customer PO and enter the new Invoice number." },
      { status: 400 }
    );
  }

  const newPo = newPoId
    ? await prisma.purchaseOrder.findUnique({
        where: { id: newPoId },
        include: { customer: true },
      })
    : null;

  const returnQty = batch.items.reduce((s, it) => s + it.qty, 0);
  const status =
    disposition === "Unload to Plant Storage"
      ? "UNLOADED"
      : disposition === "Divert to Another Customer"
        ? "DIVERTED"
        : disposition === "Scrap / Dispose"
          ? "SCRAP"
          : "HOLD";

  await prisma.$transaction(async (tx) => {
    await tx.customerReturn.create({
      data: {
        dispatchBatchId: batch.id,
        originalPoId: batch.poId,
        originalPoNumber: batch.poNumber,
        originalInvoice: batch.invoice,
        originalCustomer: batch.customer,
        originalVehicle: batch.vehicle,
        rejectedDate,
        returnDate,
        returnVehicle,
        rejectionReason,
        customerQualityResult: body.customerQualityResult?.trim() ?? "",
        returnWeighbridgeWeight: returnWeight,
        returnQty,
        qcDate,
        qcBy,
        purity,
        finalQuality,
        qcRemarks: body.qcRemarks?.trim() ?? "",
        disposition,
        storageLocation,
        newPoId: newPo?.id ?? "",
        newPoNumber: newPo?.poNumber ?? "",
        newCustomer: newPo?.customer.name ?? "",
        newInvoice,
        newDestination:
          body.newDestination?.trim() || newPo?.destination || "",
        handledBy: body.handledBy?.trim() ?? "",
        remarks: body.remarks?.trim() ?? "",
        status,
        certificateAttachmentId: body.certificateAttachmentId ?? null,
      },
    });

    if (disposition === "Unload to Plant Storage") {
      // Mark original dispatch items as rejected/returned so bags become available in stock
      await tx.dispatchBatch.update({
        where: { id: batch.id },
        data: { qcStatus: "Returned" },
      });
      for (const it of batch.items) {
        await tx.bag.update({
          where: { id: it.bagId },
          data: {
            location: storageLocation,
            quality: finalQuality,
            qualityApproved: true,
            qcPurity: purity,
            qcBy,
            qcDate,
            qcRemarks: body.qcRemarks?.trim() ?? "",
          },
        });
      }
    } else if (disposition === "Divert to Another Customer" && newPo) {
      const truckBatchId = `TRUCK-DIV-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      const diff = returnWeight - returnQty;
      for (const it of batch.items) {
        await tx.bag.update({
          where: { id: it.bagId },
          data: {
            quality: finalQuality,
            qualityApproved: true,
            qcPurity: purity,
            qcBy,
            qcDate,
            qcRemarks: body.qcRemarks?.trim() ?? "",
          },
        });
      }
      await tx.dispatchBatch.create({
        data: {
          truckBatchId,
          dispatchDate: returnDate,
          transporterId: batch.transporterId,
          transporterName: batch.transporterName,
          vehicle: returnVehicle,
          invoice: newInvoice,
          poId: newPo.id,
          poNumber: newPo.poNumber,
          customer: newPo.customer.name,
          destination:
            body.newDestination?.trim() ||
            newPo.destination ||
            newPo.customer.destination,
          poRequiredSize: newPo.size,
          quality: finalQuality,
          plannedPrimaryBags: batch.items.length,
          loadingShift: batch.loadingShift,
          loadedBy: body.handledBy?.trim() || batch.loadedBy,
          weighbridgeWeight: returnWeight,
          packingTotalQty: returnQty,
          weightDifference: diff,
          weightVariancePct: returnQty ? (diff / returnQty) * 100 : 0,
          qcStatus: "Approved",
          dispatchQcDate: qcDate,
          dispatchQcBy: qcBy,
          dispatchQcRemarks: "Diverted after customer rejection and Re-QC",
          items: {
            create: batch.items.map((it) => ({
              bagId: it.bagId,
              barcodeNo: it.barcodeNo,
              lot: it.lot,
              qty: it.qty,
              size: it.size,
              quality: finalQuality,
              packedDate: it.packedDate,
              location: it.location,
            })),
          },
        },
      });
    }
  });

  return NextResponse.json({ ok: true, status }, { status: 201 });
}
