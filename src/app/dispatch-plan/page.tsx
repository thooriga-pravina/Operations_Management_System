import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { DispatchPlanClient } from "@/components/DispatchPlanClient";
import { prisma } from "@/lib/prisma";
import { isApprovedQc } from "@/lib/quicklime";
import { getMasterSnapshot } from "@/lib/quicklime-server";
import { requirePageAccess } from "@/lib/server-guard";

async function DispatchPlanContent() {
  const { user, restrictedView } = await requirePageAccess("/dispatch-plan");
  if (restrictedView) return restrictedView;
  const today = new Date().toISOString().slice(0, 10);

  const [master, plans, batches, openPOs] = await Promise.all([
    getMasterSnapshot(),
    prisma.dispatchPlan.findMany({
      where: { date: today },
      orderBy: { createdAt: "asc" },
    }),
    prisma.dispatchBatch.findMany({
      where: { dispatchDate: today },
      include: { items: true },
    }),
    prisma.purchaseOrder.findMany({
      where: { status: { notIn: ["Cancelled", "Closed"] } },
      include: { customer: true },
      orderBy: { poDate: "desc" },
    }),
  ]);

  const approvedOnly = batches.filter((b) => isApprovedQc(b.qcStatus));
  const rows = plans.map((plan) => {
    const actual = approvedOnly
      .filter(
        (b) =>
          b.dispatchDate === plan.date &&
          b.poId === plan.poId &&
          b.quality === plan.quality
      )
      .reduce(
        (sum, b) =>
          sum +
          b.items
            .filter((it) => it.size === plan.size)
            .reduce((s, it) => s + it.qty, 0),
        0
      );
    const balance = Math.max(0, plan.qty - actual);
    const achievement = plan.qty > 0 ? (actual / plan.qty) * 100 : 0;
    const status =
      actual + 1e-9 >= plan.qty
        ? "COMPLETED"
        : actual > 0
          ? "PARTIALLY DISPATCHED"
          : "PENDING";
    return {
      ...plan,
      actual,
      balance: actual + 1e-9 >= plan.qty ? 0 : balance,
      achievement,
      status,
    };
  });

  return (
    <AppShell user={user}>
      <DispatchPlanClient
        master={master}
        initialRows={rows}
        openPOs={openPOs.map((p) => ({
          id: p.id,
          poNumber: p.poNumber,
          customerName: p.customer.name,
          size: p.size,
          quality: p.quality,
          destination: p.destination || p.customer.destination,
        }))}
        today={today}
        readOnly={user.role === "management"}
      />
    </AppShell>
  );
}

export default function DispatchPlanPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Dispatch Plan...
        </div>
      }
    >
      <DispatchPlanContent />
    </Suspense>
  );
}
