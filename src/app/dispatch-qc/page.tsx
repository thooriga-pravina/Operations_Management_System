import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { DispatchQcClient } from "@/components/DispatchQcClient";
import { prisma } from "@/lib/prisma";
import { getMasterSnapshot } from "@/lib/quicklime-server";
import { requirePageAccess } from "@/lib/server-guard";

async function DispatchQcContent() {
  const { user, restrictedView } = await requirePageAccess("/dispatch-qc");
  if (restrictedView) return restrictedView;
  const today = new Date().toISOString().slice(0, 10);

  const [master, batches, attachments] = await Promise.all([
    getMasterSnapshot(),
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

  return (
    <AppShell user={user}>
      <DispatchQcClient
        master={master}
        initialPending={formatted.filter((b) => b.qcStatus === "Pending")}
        initialHistory={formatted.filter((b) => b.qcStatus !== "Pending")}
        today={today}
      />
    </AppShell>
  );
}

export default function DispatchQcPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Dispatch QC Approval...
        </div>
      }
    >
      <DispatchQcContent />
    </Suspense>
  );
}
