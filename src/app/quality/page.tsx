import { Suspense } from "react";
import { connection } from "next/server";
import { AppShell } from "@/components/AppShell";
import { QualityClient } from "@/components/QualityClient";
import { prisma } from "@/lib/prisma";
import {
  getBagAllocationMaps,
  getMasterSnapshot,
} from "@/lib/quicklime-server";
import { requireServerUser } from "@/lib/server-guard";

async function QualityContent() {
  await connection();
  const user = await requireServerUser();
  const today = new Date().toISOString().slice(0, 10);

  const [master, bags, attachments, { allocatedByBagId }] = await Promise.all([
    getMasterSnapshot(),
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
  const reQcAvailable = bags.filter(
    (b) => b.reQcCompletedDate && b.qualityApproved && !allocatedByBagId.has(b.id)
  );

  return (
    <AppShell user={user}>
      <QualityClient
        master={master}
        initialPending={allBatches.filter((b) => !b.approved)}
        initialApproved={allBatches.filter((b) => b.approved)}
        initialReQc={reQcAvailable}
        today={today}
      />
    </AppShell>
  );
}

export default function QualityPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Quality Controller...
        </div>
      }
    >
      <QualityContent />
    </Suspense>
  );
}
