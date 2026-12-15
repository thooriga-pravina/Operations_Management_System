import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { BarcodesClient } from "@/components/BarcodesClient";
import { prisma } from "@/lib/prisma";
import {
  getBagAllocationMaps,
  getMasterSnapshot,
} from "@/lib/quicklime-server";
import { requirePageAccess } from "@/lib/server-guard";

async function BarcodesContent() {
  const { user, restrictedView } = await requirePageAccess("/barcodes");
  if (restrictedView) return restrictedView;
  const [master, tokens, bags, { allocatedByBagId, approvedByBagId }] =
    await Promise.all([
      getMasterSnapshot(),
      prisma.barcodeToken.findMany({ orderBy: { ordinal: "asc" } }),
      prisma.bag.findMany({
        orderBy: { createdAt: "desc" },
        take: 150,
        select: {
          id: true,
          barcodeNo: true,
          qrToken: true,
          size: true,
          qty: true,
          lot: true,
          quality: true,
          qualityApproved: true,
          qcPurity: true,
          publicViewMode: true,
          publicImageId: true,
          publicRedirectUrl: true,
          publicNote: true,
          stealthMode: true,
          isActive: true,
          packedDate: true,
          expiryDate: true,
        },
      }),
      getBagAllocationMaps(),
    ]);

  const counts = {
    total: tokens.length,
    unused: tokens.filter((t) => t.status === "UNUSED").length,
    used: tokens.filter((t) => t.status === "USED").length,
    damaged: tokens.filter((t) => t.status === "DAMAGED").length,
    cancelled: tokens.filter((t) => t.status === "CANCELLED").length,
  };

  return (
    <AppShell user={user}>
      <BarcodesClient
        userRole={user.role}
        initialCounts={counts}
        initialUnused={tokens.filter((t) => t.status === "UNUSED").slice(0, 120)}
        initialExceptions={tokens
          .filter((t) => t.status === "DAMAGED" || t.status === "CANCELLED")
          .slice(-50)
          .reverse()}
        initialBags={bags.map((b) => ({
          ...b,
          dispatchStatus: approvedByBagId.has(b.id)
            ? "DISPATCHED"
            : allocatedByBagId.has(b.id)
              ? "PENDING DISPATCH QC"
              : "AVAILABLE",
        }))}
        publicImages={master.publicImages.map(({ id, label, isBuiltIn }) => ({
          id,
          label,
          isBuiltIn,
        }))}
        initialMasterDefaults={{
          defaultPublicViewMode: master.defaultPublicViewMode,
          defaultPublicImageId: master.defaultPublicImageId,
          defaultPublicRedirectUrl: master.defaultPublicRedirectUrl,
          publicBrandTitle: master.publicBrandTitle,
          publicFooterNote: master.publicFooterNote,
          publicVisibleFields: master.publicVisibleFields,
        }}
        masterOptions={{
          kilns: master.kilns,
          screens: master.screens,
          sizes: master.sizes,
          silos: master.silos,
          shifts: master.shifts,
          qualities: master.qualities,
          locations: master.locations,
          packingTeam: master.packingTeam.filter((m) => m.active).map((m) => m.name),
          qualityTeam: master.qualityTeam.filter((m) => m.active).map((m) => m.name),
        }}
      />
    </AppShell>
  );
}

export default function BarcodesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f5f7fa] p-8 text-sm text-slate-500">
          Loading Barcode Management...
        </div>
      }
    >
      <BarcodesContent />
    </Suspense>
  );
}
