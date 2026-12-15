import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { ReturnsClient } from "@/components/ReturnsClient";
import { prisma } from "@/lib/prisma";
import { getMasterSnapshot } from "@/lib/quicklime-server";
import { requirePageAccess } from "@/lib/server-guard";

async function ReturnsContent() {
  const { user, restrictedView } = await requirePageAccess("/returns");
  if (restrictedView) return restrictedView;
  const today = new Date().toISOString().slice(0, 10);

  const [master, approvedBatches, returns, openPOs, attachments] =
    await Promise.all([
      getMasterSnapshot(),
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
        select: { id: true, fileName: true },
      }),
    ]);

  const attMap = new Map(attachments.map((a) => [a.id, a]));
  const eligible = approvedBatches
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

  return (
    <AppShell user={user}>
      <ReturnsClient
        master={master}
        initialEligible={eligible}
        initialReturns={returns.map((r) => ({
          ...r,
          certificate: r.certificateAttachmentId
            ? attMap.get(r.certificateAttachmentId) ?? null
            : null,
        }))}
        openPOs={openPOs.map((p) => ({
          id: p.id,
          poNumber: p.poNumber,
          customerName: p.customer.name,
          destination: p.destination || p.customer.destination,
          qty: p.qty,
        }))}
        today={today}
      />
    </AppShell>
  );
}

export default function ReturnsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Customer Returns...
        </div>
      }
    >
      <ReturnsContent />
    </Suspense>
  );
}
