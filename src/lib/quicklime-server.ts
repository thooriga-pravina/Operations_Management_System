import { prisma } from "@/lib/prisma";
import { ensureSeeded } from "@/lib/seed";
import {
  DEFAULT_MASTER_LISTS,
  DEFAULT_PUBLIC_BRAND_TITLE,
  DEFAULT_PUBLIC_FIELDS,
  DEFAULT_PUBLIC_FOOTER_NOTE,
  isApprovedQc,
  isRejectedQc,
  monthEndDate,
  parseJsonStringArray,
  parsePublicFieldsJson,
  shelfStatusAsOf,
  type PublicFieldKey,
  type ShelfRules,
} from "@/lib/quicklime";

export interface MasterSnapshot {
  kilns: string[];
  screens: string[];
  sizes: string[];
  silos: string[];
  shifts: string[];
  qualities: string[];
  locations: string[];
  shelfLife: number;
  w1: number;
  w2: number;
  dead: number;
  defaultPackingPersonId: string;
  defaultQualityControllerId: string;
  openingMigrationClosed: boolean;
  defaultPublicViewMode: string;
  defaultPublicImageId: string | null;
  defaultPublicRedirectUrl: string;
  publicBrandTitle: string;
  publicFooterNote: string;
  publicVisibleFields: PublicFieldKey[];
  packingTeam: Array<{
    id: string;
    employeeId: string;
    name: string;
    designation: string;
    active: boolean;
  }>;
  qualityTeam: Array<{
    id: string;
    employeeId: string;
    name: string;
    designation: string;
    active: boolean;
  }>;
  transporters: Array<{
    id: string;
    code: string;
    name: string;
    contact: string;
    mobile: string;
    altMobile: string;
    email: string;
    address: string;
    gst: string;
    pan: string;
    vendorId: string;
    remarks: string;
    active: boolean;
  }>;
  publicImages: Array<{
    id: string;
    label: string;
    mimeType: string;
    isBuiltIn: boolean;
  }>;
}

export async function getMasterSnapshot(): Promise<MasterSnapshot> {
  await ensureSeeded();

  const [cfg, team, transporters, publicImages] = await Promise.all([
    prisma.masterConfig.findUnique({ where: { id: "default" } }),
    prisma.teamMember.findMany({ orderBy: { name: "asc" } }),
    prisma.transporter.findMany({ orderBy: { name: "asc" } }),
    prisma.publicImage.findMany({
      orderBy: [{ isBuiltIn: "desc" }, { createdAt: "desc" }],
      select: { id: true, label: true, mimeType: true, isBuiltIn: true },
    }),
  ]);

  return {
    kilns: parseJsonStringArray(cfg?.kilns ?? "", DEFAULT_MASTER_LISTS.kilns),
    screens: parseJsonStringArray(
      cfg?.screens ?? "",
      DEFAULT_MASTER_LISTS.screens
    ),
    sizes: parseJsonStringArray(cfg?.sizes ?? "", DEFAULT_MASTER_LISTS.sizes),
    silos: parseJsonStringArray(cfg?.silos ?? "", DEFAULT_MASTER_LISTS.silos),
    shifts: parseJsonStringArray(cfg?.shifts ?? "", DEFAULT_MASTER_LISTS.shifts),
    qualities: parseJsonStringArray(
      cfg?.qualities ?? "",
      DEFAULT_MASTER_LISTS.qualities
    ),
    locations: parseJsonStringArray(
      cfg?.locations ?? "",
      DEFAULT_MASTER_LISTS.locations
    ),
    shelfLife: cfg?.shelfLife ?? DEFAULT_MASTER_LISTS.shelfLife,
    w1: cfg?.w1 ?? DEFAULT_MASTER_LISTS.w1,
    w2: cfg?.w2 ?? DEFAULT_MASTER_LISTS.w2,
    dead: cfg?.dead ?? DEFAULT_MASTER_LISTS.dead,
    defaultPackingPersonId: cfg?.defaultPackingPersonId ?? "",
    defaultQualityControllerId: cfg?.defaultQualityControllerId ?? "",
    openingMigrationClosed: cfg?.openingMigrationClosed ?? false,
    defaultPublicViewMode: cfg?.defaultPublicViewMode ?? "customer_card",
    defaultPublicImageId: cfg?.defaultPublicImageId ?? publicImages[0]?.id ?? null,
    defaultPublicRedirectUrl: cfg?.defaultPublicRedirectUrl ?? "",
    publicBrandTitle: cfg?.publicBrandTitle ?? DEFAULT_PUBLIC_BRAND_TITLE,
    publicFooterNote: cfg?.publicFooterNote ?? DEFAULT_PUBLIC_FOOTER_NOTE,
    publicVisibleFields:
      parsePublicFieldsJson(cfg?.publicVisibleFields) ?? DEFAULT_PUBLIC_FIELDS,
    packingTeam: team
      .filter((t) => t.team === "packing")
      .map(({ id, employeeId, name, designation, active }) => ({
        id,
        employeeId,
        name,
        designation,
        active,
      })),
    qualityTeam: team
      .filter((t) => t.team === "quality")
      .map(({ id, employeeId, name, designation, active }) => ({
        id,
        employeeId,
        name,
        designation,
        active,
      })),
    transporters: transporters.map((t) => ({
      id: t.id,
      code: t.code,
      name: t.name,
      contact: t.contact,
      mobile: t.mobile,
      altMobile: t.altMobile,
      email: t.email,
      address: t.address,
      gst: t.gst,
      pan: t.pan,
      vendorId: t.vendorId,
      remarks: t.remarks,
      active: t.active,
    })),
    publicImages,
  };
}

export async function getBagAllocationMaps() {
  const items = await prisma.dispatchItem.findMany({
    include: { dispatchBatch: true },
  });

  const allocatedByBagId = new Map<string, (typeof items)[number]["dispatchBatch"]>();
  const approvedByBagId = new Map<string, (typeof items)[number]["dispatchBatch"]>();

  for (const row of items) {
    if (!isRejectedQc(row.dispatchBatch.qcStatus)) {
      allocatedByBagId.set(row.bagId, row.dispatchBatch);
    }
    if (isApprovedQc(row.dispatchBatch.qcStatus)) {
      approvedByBagId.set(row.bagId, row.dispatchBatch);
    }
  }

  return { allocatedByBagId, approvedByBagId };
}

export async function computePoSupplyRows() {
  const [pos, dispatches, returns] = await Promise.all([
    prisma.purchaseOrder.findMany({
      include: {
        customer: true,
        revisions: { orderBy: { revisionNo: "asc" } },
      },
      orderBy: { poDate: "desc" },
    }),
    prisma.dispatchBatch.findMany({
      include: { items: true },
    }),
    prisma.customerReturn.findMany({
      where: { status: { in: ["DIVERTED", "UNLOADED"] } },
    }),
  ]);

  return pos.map((po) => {
    const grossApproved = dispatches
      .filter((d) => d.poId === po.id && isApprovedQc(d.qcStatus))
      .reduce(
        (sum, d) => sum + d.items.reduce((s, it) => s + it.qty, 0),
        0
      );

    const returnedQty = returns
      .filter((r) => r.originalPoId === po.id)
      .reduce((sum, r) => sum + r.returnQty, 0);

    const approved = Math.max(0, grossApproved - returnedQty);
    const pending = dispatches
      .filter(
        (d) =>
          d.poId === po.id &&
          !isRejectedQc(d.qcStatus) &&
          !isApprovedQc(d.qcStatus)
      )
      .reduce(
        (sum, d) => sum + d.items.reduce((s, it) => s + it.qty, 0),
        0
      );

    const balance = po.qty - approved;
    let status = po.status;
    if (status !== "Closed" && status !== "Cancelled") {
      if (approved <= 0) status = "Open";
      else if (balance > 0.0005) status = "Partially Supplied";
      else if (Math.abs(balance) <= 0.0005) status = "Completed";
      else status = "Over Supplied";
    }

    return {
      id: po.id,
      poDate: po.poDate,
      poReceivedDate: po.poReceivedDate,
      poApprovedDate: po.poApprovedDate,
      customerId: po.customerId,
      customerName: po.customer.name,
      poNumber: po.poNumber,
      revCount: po.revisions.length,
      size: po.size,
      quality: po.quality,
      qty: po.qty,
      originalQty: po.originalQty,
      approved,
      pending,
      balance,
      dueDate: po.dueDate,
      destination: po.destination,
      marketing: po.marketing,
      remarks: po.remarks,
      status,
      revisions: po.revisions,
    };
  });
}

export async function computeDashboardSnapshot(
  mode: "date" | "month",
  selectedDate: string,
  selectedMonth: string
) {
  const master = await getMasterSnapshot();
  const rules: ShelfRules = {
    shelfLife: master.shelfLife,
    w1: master.w1,
    w2: master.w2,
    dead: master.dead,
  };

  const from = mode === "date" ? selectedDate : `${selectedMonth}-01`;
  const to = mode === "date" ? selectedDate : monthEndDate(selectedMonth);

  const [bags, dispatchItems, poSupplyRows] = await Promise.all([
    prisma.bag.findMany({ orderBy: { packedDate: "asc" } }),
    prisma.dispatchItem.findMany({ include: { dispatchBatch: true } }),
    computePoSupplyRows(),
  ]);

  const activeDispatchDateByBag = new Map<string, string>();
  for (const di of dispatchItems) {
    if (!isRejectedQc(di.dispatchBatch.qcStatus)) {
      activeDispatchDateByBag.set(di.bagId, di.dispatchBatch.dispatchDate);
    }
  }

  const periodBags = bags.filter(
    (b) =>
      b.stockSource !== "OPENING_STOCK" &&
      b.packedDate >= from &&
      b.packedDate <= to
  );
  const periodDispatches = dispatchItems.filter(
    (di) =>
      isApprovedQc(di.dispatchBatch.qcStatus) &&
      di.dispatchBatch.dispatchDate >= from &&
      di.dispatchBatch.dispatchDate <= to
  );

  const packedQty = periodBags.reduce((s, b) => s + b.qty, 0);
  const dispatchedQty = periodDispatches.reduce((s, di) => s + di.qty, 0);

  const availableAsOfTo = bags.filter((b) => {
    if (b.packedDate > to) return false;
    const allocDate = activeDispatchDateByBag.get(b.id);
    if (!allocDate) return true;
    return allocDate > to;
  });

  const availableQty = availableAsOfTo.reduce((s, b) => s + b.qty, 0);

  const counts = {
    safe: 0,
    first: 0,
    second: 0,
    dead: 0,
    expired: 0,
  };

  const expiredBags = [];
  for (const b of availableAsOfTo) {
    const sh = shelfStatusAsOf(b.packedDate, to, rules, false);
    if (sh.cls === "safe") counts.safe++;
    else if (sh.cls === "first") counts.first++;
    else if (sh.cls === "second") counts.second++;
    else if (sh.cls === "dead") counts.dead++;
    else if (sh.cls === "expired") {
      counts.expired++;
      expiredBags.push({
        id: b.id,
        barcodeNo: b.barcodeNo,
        qrToken: b.qrToken,
        lot: b.lot || b.packingLot,
        packedDate: b.packedDate,
        shift: b.shift,
        kiln: b.kiln,
        screen: b.screen,
        size: b.size,
        silo: b.silo,
        qty: b.qty,
        quality: b.qualityApproved
          ? b.quality
          : b.reQcRequired
            ? "RE-QC PENDING"
            : "PENDING QC",
        qcPurity: b.qcPurity,
        qcBy: b.qcBy,
        location: b.location,
        shelfEnd: sh.endDate,
        daysExpired: Math.abs(Number(sh.days ?? 0)),
      });
    }
  }

  const puritySummary = master.qualities.map((quality) => {
    const qBags = availableAsOfTo.filter(
      (b) => b.qualityApproved && b.quality === quality
    );
    const rows = master.sizes
      .map((size) => {
        const sBags = qBags.filter((b) => b.size === size);
        return {
          size,
          bags: sBags.length,
          qty: sBags.reduce((s, b) => s + b.qty, 0),
        };
      })
      .filter((r) => r.bags > 0 || r.qty > 0);
    return {
      quality,
      rows,
      totalBags: qBags.length,
      totalQty: qBags.reduce((s, b) => s + b.qty, 0),
    };
  });

  const storageSummary = master.locations.map((location) => {
    const lBags = availableAsOfTo.filter((b) => b.location === location);
    const rows = master.sizes
      .map((size) => {
        const sBags = lBags.filter((b) => b.size === size);
        return {
          size,
          bags: sBags.length,
          qty: sBags.reduce((s, b) => s + b.qty, 0),
        };
      })
      .filter((r) => r.bags > 0 || r.qty > 0);
    return {
      location,
      rows,
      totalBags: lBags.length,
      totalQty: lBags.reduce((s, b) => s + b.qty, 0),
    };
  });

  return {
    mode,
    from,
    to,
    packedQty,
    packedBagsCount: periodBags.length,
    dispatchedQty,
    dispatchedBagsCount: periodDispatches.length,
    availableQty,
    availableBagsCount: availableAsOfTo.length,
    shelfCounts: counts,
    expiredBags,
    poSupplyRows,
    puritySummary,
    storageSummary,
  };
}

export async function getBagFullTraceability(bagId: string) {
  const master = await getMasterSnapshot();
  const bag = await prisma.bag.findUnique({
    where: { id: bagId },
    include: {
      publicImage: { select: { id: true, label: true } },
      dispatchItems: {
        include: { dispatchBatch: true },
        orderBy: { id: "desc" },
      },
      stockTransfers: { orderBy: { createdAt: "desc" } },
      _count: { select: { scanLogs: true } },
    },
  });
  if (!bag) return null;

  const today = new Date().toISOString().slice(0, 10);
  const activeAlloc = bag.dispatchItems.find(
    (d) => !isRejectedQc(d.dispatchBatch.qcStatus)
  );
  const approvedDisp = bag.dispatchItems.find((d) =>
    isApprovedQc(d.dispatchBatch.qcStatus)
  );

  const shelf = shelfStatusAsOf(
    bag.packedDate,
    today,
    {
      shelfLife: master.shelfLife,
      w1: master.w1,
      w2: master.w2,
      dead: master.dead,
    },
    Boolean(approvedDisp)
  );

  let qcAttachment = null;
  if (bag.qcAttachmentId) {
    qcAttachment = await prisma.attachment.findUnique({
      where: { id: bag.qcAttachmentId },
      select: { id: true, fileName: true, sizeBytes: true },
    });
  }

  let qcHistory: unknown[] = [];
  try {
    qcHistory = JSON.parse(bag.qcHistory) as unknown[];
  } catch {
    qcHistory = [];
  }

  return {
    id: bag.id,
    barcodeNo: bag.barcodeNo,
    qrToken: bag.qrToken,
    stockSource: bag.stockSource,
    openingGroupNo: bag.openingGroupNo,
    openingStockAsOf: bag.openingStockAsOf,
    batchId: bag.batchId,
    batchNo: bag.batchNo,
    packedDate: bag.packedDate,
    manufacturingDate: bag.manufacturingDate,
    shift: bag.shift,
    kiln: bag.kiln,
    screen: bag.screen,
    size: bag.size,
    silo: bag.silo,
    qty: bag.qty,
    location: bag.location,
    originalLocation: bag.originalLocation,
    packedBy: bag.packedBy,
    remarks: bag.remarks,
    packingLot: bag.packingLot,
    lot: bag.lot,
    quality: bag.quality,
    qualityApproved: bag.qualityApproved,
    qcPurity: bag.qcPurity,
    qcBy: bag.qcBy,
    qcDate: bag.qcDate,
    qcRemarks: bag.qcRemarks,
    qcAttachment,
    qcHistory,
    reQcRequired: bag.reQcRequired,
    reQcReason: bag.reQcReason,
    reQcCompletedDate: bag.reQcCompletedDate,
    publicViewMode:
      bag.publicViewMode === "inherit"
        ? master.defaultPublicViewMode
        : bag.publicViewMode,
    rawPublicViewMode: bag.publicViewMode,
    publicImage:
      bag.publicImage ??
      (master.defaultPublicImageId
        ? master.publicImages.find((i) => i.id === master.defaultPublicImageId) ??
          null
        : null),
    publicRedirectUrl:
      bag.publicRedirectUrl || master.defaultPublicRedirectUrl,
    publicVisibleFields: parsePublicFieldsJson(bag.publicVisibleFields),
    publicNote: bag.publicNote,
    stealthMode: bag.stealthMode,
    isActive: bag.isActive,
    shelf,
    allocationStatus: approvedDisp
      ? "DISPATCHED"
      : activeAlloc
        ? "PENDING DISPATCH QC"
        : "AVAILABLE",
    dispatchInfo: activeAlloc
      ? {
          truckBatchId: activeAlloc.dispatchBatch.truckBatchId,
          dispatchDate: activeAlloc.dispatchBatch.dispatchDate,
          vehicle: activeAlloc.dispatchBatch.vehicle,
          transporterName: activeAlloc.dispatchBatch.transporterName,
          invoice: activeAlloc.dispatchBatch.invoice,
          poNumber: activeAlloc.dispatchBatch.poNumber,
          customer: activeAlloc.dispatchBatch.customer,
          destination: activeAlloc.dispatchBatch.destination,
          qcStatus: activeAlloc.dispatchBatch.qcStatus,
          weighbridgeWeight: activeAlloc.dispatchBatch.weighbridgeWeight,
          weightDifference: activeAlloc.dispatchBatch.weightDifference,
        }
      : null,
    transfers: bag.stockTransfers,
    totalScans: bag._count.scanLogs,
  };
}
