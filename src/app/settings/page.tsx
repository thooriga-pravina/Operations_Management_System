import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import type { SampleBagPreview } from "@/components/PublicQrStudioWidgets";
import {
  SettingsClient,
  type TeamUserAccount,
} from "@/components/SettingsClient";
import { prisma } from "@/lib/prisma";
import { getMasterSnapshot } from "@/lib/quicklime-server";
import { requirePageAccess } from "@/lib/server-guard";

async function SettingsContent() {
  const { user, restrictedView } = await requirePageAccess("/settings");
  if (restrictedView) return restrictedView;

  const [master, rawUsers, latestBag, bagsCount] = await Promise.all([
    getMasterSnapshot(),
    prisma.user.findMany({
      orderBy: [{ active: "desc" }, { createdAt: "asc" }],
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        active: true,
        createdAt: true,
        _count: { select: { bags: true, scanLogs: true } },
      },
    }),
    prisma.bag.findFirst({
      orderBy: { createdAt: "desc" },
      select: {
        barcodeNo: true,
        size: true,
        qty: true,
        quality: true,
        qualityApproved: true,
        qcPurity: true,
        lot: true,
        packedDate: true,
      },
    }),
    prisma.bag.count(),
  ]);

  const initialUsers: TeamUserAccount[] = rawUsers.map((u) => ({
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    active: u.active,
    createdAt: u.createdAt.toISOString(),
    bagsCount: u._count.bags,
    scansCount: u._count.scanLogs,
  }));

  const sampleBag: SampleBagPreview | undefined = latestBag
    ? {
        barcodeNo: latestBag.barcodeNo,
        size: latestBag.size,
        qty: latestBag.qty,
        quality: latestBag.quality,
        qualityApproved: latestBag.qualityApproved,
        qcPurity: latestBag.qcPurity,
        lot: latestBag.lot,
        packedDate: latestBag.packedDate,
      }
    : undefined;

  return (
    <AppShell user={user}>
      <SettingsClient
        initialMaster={master}
        initialUsers={initialUsers}
        currentUserId={user.id}
        userRole={user.role}
        sampleBag={sampleBag}
        totalBagsCount={bagsCount}
      />
    </AppShell>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Master Setup...
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
