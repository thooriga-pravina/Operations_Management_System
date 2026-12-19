import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { OrdersClient } from "@/components/OrdersClient";
import { prisma } from "@/lib/prisma";
import {
  computePoSupplyRows,
  getMasterSnapshot,
} from "@/lib/quicklime-server";
import { requirePageAccess } from "@/lib/server-guard";

async function OrdersContent() {
  const { user, restrictedView } = await requirePageAccess("/orders");
  if (restrictedView) return restrictedView;
  const today = new Date().toISOString().slice(0, 10);

  const [master, customers, pos] = await Promise.all([
    getMasterSnapshot(),
    prisma.customer.findMany({ orderBy: { name: "asc" } }),
    computePoSupplyRows(),
  ]);

  return (
    <AppShell user={user}>
      <OrdersClient
        master={master}
        initialCustomers={customers}
        initialPOs={pos}
        today={today}
        readOnly={user.role === "management"}
        userRole={user.role}
      />
    </AppShell>
  );
}

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Customer PO...
        </div>
      }
    >
      <OrdersContent />
    </Suspense>
  );
}
