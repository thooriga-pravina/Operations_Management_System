import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { computePoSupplyRows } from "@/lib/quicklime-server";
import { DISPATCH_READ_ROLES } from "@/lib/roles";
import { ensureSeeded } from "@/lib/seed";

export async function GET(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    DISPATCH_READ_ROLES,
    "view Invoice Traceability"
  );
  if ("response" in guard) return guard.response;

  const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase() ?? "";

  const [batches, poRows, customers, attachments] = await Promise.all([
    prisma.dispatchBatch.findMany({
      where: { invoice: { not: "" } },
      include: { items: { include: { bag: true } } },
      orderBy: [{ dispatchDate: "desc" }, { invoice: "asc" }],
    }),
    computePoSupplyRows(),
    prisma.customer.findMany({ orderBy: { name: "asc" } }),
    prisma.attachment.findMany({
      where: { kind: "dispatch" },
      select: { id: true, fileName: true, sizeBytes: true },
    }),
  ]);

  const poMap = new Map(poRows.map((p) => [p.id, p]));
  const attMap = new Map(attachments.map((a) => [a.id, a]));

  const invoices = batches
    .map((b) => {
      const po = poMap.get(b.poId) ?? null;
      return {
        id: b.id,
        truckBatchId: b.truckBatchId,
        dispatchDate: b.dispatchDate,
        invoice: b.invoice,
        poId: b.poId,
        poNumber: po?.poNumber ?? b.poNumber,
        vehicle: b.vehicle,
        transporterName: b.transporterName,
        customer: b.customer,
        destination: b.destination,
        size: b.poRequiredSize,
        sizeMix: Array.from(new Set(b.items.map((it) => it.size))).join(" + "),
        quality: b.quality,
        bagsCount: b.items.length,
        qty: b.items.reduce((s, it) => s + it.qty, 0),
        status: b.qcStatus,
        dispatchQcDate: b.dispatchQcDate,
        dispatchQcBy: b.dispatchQcBy,
        dispatchQcRemarks: b.dispatchQcRemarks,
        certificate: b.certificateAttachmentId
          ? attMap.get(b.certificateAttachmentId) ?? null
          : null,
        poDetails: po,
        bagRows: b.items.map((it) => {
          const bag = it.bag;
          let prior = "";
          try {
            const hist = JSON.parse(bag.qcHistory) as Array<{
              quality?: string;
              purity?: number | null;
            }>;
            prior = hist
              .map(
                (h) =>
                  `${h.quality ?? ""}${h.purity != null ? ` (${h.purity}%)` : ""}`
              )
              .filter(Boolean)
              .join(" -> ");
          } catch {
            prior = "";
          }
          return {
            barcodeNo: bag.barcodeNo,
            batchNo: bag.batchNo,
            packedDate: bag.packedDate,
            size: bag.size,
            qty: bag.qty,
            originalLot: bag.packingLot || it.lot,
            finalLot: bag.lot || it.lot,
            quality: bag.quality,
            qcPurity: bag.qcPurity,
            qcBy: bag.qcBy,
            qcDate: bag.qcDate,
            qcHistoryText: prior || "-",
            location: bag.location,
          };
        }),
      };
    })
    .filter((inv) =>
      !q
        ? true
        : inv.invoice.toLowerCase().includes(q) ||
          inv.poNumber.toLowerCase().includes(q)
    );

  return NextResponse.json({
    invoices,
    purchaseOrders: poRows,
    customers,
  });
}
