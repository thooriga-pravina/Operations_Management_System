import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { InvoicesClient } from "@/components/InvoicesClient";
import { prisma } from "@/lib/prisma";
import { computePoSupplyRows } from "@/lib/quicklime-server";
import { requirePageAccess } from "@/lib/server-guard";

async function InvoicesContent() {
  const { user, restrictedView } = await requirePageAccess("/invoices");
  if (restrictedView) return restrictedView;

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
      select: { id: true, fileName: true },
    }),
  ]);

  const poMap = new Map(poRows.map((p) => [p.id, p]));
  const attMap = new Map(attachments.map((a) => [a.id, a]));

  const invoices = batches.map((b) => {
    const po = poMap.get(b.poId) ?? null;
    return {
      id: b.id,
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
      bagRows: b.items.map((it) => ({
        barcodeNo: it.bag.barcodeNo,
        batchNo: it.bag.batchNo,
        packedDate: it.bag.packedDate,
        size: it.bag.size,
        qty: it.bag.qty,
        originalLot: it.bag.packingLot || it.lot,
        finalLot: it.bag.lot || it.lot,
        quality: it.bag.quality,
        qcPurity: it.bag.qcPurity,
        qcBy: it.bag.qcBy,
        qcDate: it.bag.qcDate,
        qcHistoryText: "-",
        location: it.bag.location,
      })),
    };
  });

  return (
    <AppShell user={user}>
      <InvoicesClient
        initialInvoices={invoices}
        purchaseOrders={poRows}
        customers={customers}
      />
    </AppShell>
  );
}

export default function InvoicesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Invoice Traceability...
        </div>
      }
    >
      <InvoicesContent />
    </Suspense>
  );
}
