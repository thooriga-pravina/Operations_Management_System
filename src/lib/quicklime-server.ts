import { prisma } from "@/lib/prisma";
import { ensureSeeded } from "@/lib/seed";
import {
  DEFAULT_MASTER_LISTS,
  DEFAULT_PUBLIC_BRAND_TITLE,
  DEFAULT_PUBLIC_FIELDS,
  DEFAULT_PUBLIC_FOOTER_NOTE,
  QC_REJECTED_LABEL,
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

  const cfg = await prisma.masterConfig.findUnique({ where: { id: "default" } });
  const team = await prisma.teamMember.findMany({ orderBy: { name: "asc" } });
  const transporters = await prisma.transporter.findMany({
    orderBy: { name: "asc" },
  });
  const publicImages = await prisma.publicImage.findMany({
    orderBy: [{ isBuiltIn: "desc" }, { createdAt: "desc" }],
    select: { id: true, label: true, mimeType: true, isBuiltIn: true },
  });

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

  return formatPoSupplyRows(pos, dispatches, returns);
}

type PoSupplySourceRow = Awaited<
  ReturnType<
    typeof prisma.purchaseOrder.findMany<{
      include: { customer: true; revisions: true };
    }>
  >
>[number];

type DispatchWithItemsRow = Awaited<
  ReturnType<
    typeof prisma.dispatchBatch.findMany<{ include: { items: true } }>
  >
>[number];

type CustomerReturnRow = Awaited<
  ReturnType<typeof prisma.customerReturn.findMany>
>[number];

function formatPoSupplyRows(
  pos: PoSupplySourceRow[],
  dispatches: DispatchWithItemsRow[],
  returns: CustomerReturnRow[]
) {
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

type RecentScanLogRecord = {
  id: string;
  barcodeNo: string;
  codeType: string;
  viewerRole: string;
  servedMode: string;
  userId: string | null;
  servedImageId: string | null;
  ipHash: string | null;
  userAgent: string;
  geoCity: string;
  geoRegion: string;
  geoCountry: string;
  scannedAt: Date;
};

function buildScanAnalytics(
  roleCounts: Array<{ viewerRole: string; _count: { _all: number } }>,
  scans24h: number,
  recentRawLogs: RecentScanLogRecord[],
  since24hMs: number,
  userMap: Map<string, string>,
  imageMap: Map<string, string>
) {
  let publicScans = 0;
  let staffScans = 0;
  for (const row of roleCounts) {
    if (row.viewerRole === "public") publicScans += row._count._all;
    else if (row.viewerRole === "staff") staffScans += row._count._all;
  }
  const totalScans =
    roleCounts.reduce((sum, row) => sum + row._count._all, 0) ||
    publicScans + staffScans;

  const uniquePublicIps24hSet = new Set<string>();
  const byBag = new Map<
    string,
    {
      barcodeNo: string;
      totalScans: number;
      publicScans: number;
      staffScans: number;
      publicIps: Set<string>;
      lastScannedAt: string;
    }
  >();

  for (const log of recentRawLogs) {
    if (
      log.viewerRole === "public" &&
      log.ipHash &&
      log.scannedAt.getTime() >= since24hMs
    ) {
      uniquePublicIps24hSet.add(log.ipHash);
    }

    let agg = byBag.get(log.barcodeNo);
    if (!agg) {
      agg = {
        barcodeNo: log.barcodeNo,
        totalScans: 0,
        publicScans: 0,
        staffScans: 0,
        publicIps: new Set<string>(),
        lastScannedAt: log.scannedAt.toISOString(),
      };
      byBag.set(log.barcodeNo, agg);
    }

    agg.totalScans += 1;
    if (log.viewerRole === "public") {
      agg.publicScans += 1;
      if (log.ipHash) agg.publicIps.add(log.ipHash);
    } else {
      agg.staffScans += 1;
    }
  }

  const topBags = Array.from(byBag.values())
    .map((agg) => {
      const uniqueIpCount = agg.publicIps.size;
      let alertReason: string | null = null;
      if (uniqueIpCount >= 3) {
        alertReason = `Multi-device QR scan (${uniqueIpCount} IPs)`;
      } else if (agg.publicScans >= 5) {
        alertReason = `High public scan burst (${agg.publicScans}x)`;
      }
      return {
        barcodeNo: agg.barcodeNo,
        totalScans: agg.totalScans,
        publicScans: agg.publicScans,
        staffScans: agg.staffScans,
        uniqueIpCount,
        lastScannedAt: agg.lastScannedAt,
        alertReason,
      };
    })
    .sort((a, b) => {
      const aAlert = a.alertReason ? 1 : 0;
      const bAlert = b.alertReason ? 1 : 0;
      if (bAlert !== aAlert) return bAlert - aAlert;
      if (b.totalScans !== a.totalScans) return b.totalScans - a.totalScans;
      return b.lastScannedAt.localeCompare(a.lastScannedAt);
    })
    .slice(0, 6);

  const recentScans = recentRawLogs.slice(0, 8).map((log) => ({
    id: log.id,
    barcodeNo: log.barcodeNo,
    codeType: log.codeType,
    viewerRole: log.viewerRole,
    servedMode: log.servedMode,
    userName: log.userId ? userMap.get(log.userId) ?? null : null,
    servedImageLabel: log.servedImageId
      ? imageMap.get(log.servedImageId) ?? null
      : null,
    ipHash: log.ipHash,
    userAgent: log.userAgent,
    geoCity: log.geoCity,
    geoRegion: log.geoRegion,
    geoCountry: log.geoCountry,
    scannedAt: log.scannedAt.toISOString(),
  }));

  return {
    totalScans,
    publicScans,
    staffScans,
    scans24h,
    uniquePublicIps24h: uniquePublicIps24hSet.size,
    topBags,
    recentScans,
  };
}

export async function computeDashboardSnapshot(
  mode: "date" | "month",
  selectedDate: string,
  selectedMonth: string
) {
  await ensureSeeded();

  const from = mode === "date" ? selectedDate : `${selectedMonth}-01`;
  const to = mode === "date" ? selectedDate : monthEndDate(selectedMonth);

  const since24hMs = Date.now() - 24 * 60 * 60 * 1000;
  const since24h = new Date(since24hMs);

  const master = await getMasterSnapshot();
  const bags = await prisma.bag.findMany({ orderBy: { packedDate: "asc" } });
  const pos = await prisma.purchaseOrder.findMany({
    include: {
      customer: true,
      revisions: { orderBy: { revisionNo: "asc" } },
    },
    orderBy: { poDate: "desc" },
  });
  const dispatches = await prisma.dispatchBatch.findMany({
    include: { items: true },
  });
  const returns = await prisma.customerReturn.findMany({
    where: { status: { in: ["DIVERTED", "UNLOADED"] } },
  });
  const stockTransfers = await prisma.stockTransfer.findMany();
  const scanRoleCounts = await prisma.scanLog.groupBy({
    by: ["viewerRole"],
    _count: { _all: true },
  });
  const scans24h = await prisma.scanLog.count({
    where: { scannedAt: { gte: since24h } },
  });
  const recentRawLogs = await prisma.scanLog.findMany({
    orderBy: { scannedAt: "desc" },
    take: 250,
    select: {
      id: true,
      barcodeNo: true,
      codeType: true,
      viewerRole: true,
      servedMode: true,
      userId: true,
      servedImageId: true,
      ipHash: true,
      userAgent: true,
      geoCity: true,
      geoRegion: true,
      geoCountry: true,
      scannedAt: true,
    },
  });
  const users = await prisma.user.findMany({
    select: { id: true, name: true },
  });

  const rules: ShelfRules = {
    shelfLife: master.shelfLife,
    w1: master.w1,
    w2: master.w2,
    dead: master.dead,
  };

  const poSupplyRows = formatPoSupplyRows(pos, dispatches, returns);
  const dispatchItems = dispatches.flatMap((batch) =>
    batch.items.map((item) => ({ ...item, dispatchBatch: batch }))
  );
  const pendingDispatchQcCount = dispatches.filter(
    (d) => d.qcStatus === "Pending"
  ).length;
  const pendingLabQcCount = bags.filter(
    (b) => !b.qualityApproved && b.quality !== QC_REJECTED_LABEL
  ).length;
  const rejectedLabQcCount = bags.filter(
    (b) => !b.qualityApproved && b.quality === QC_REJECTED_LABEL
  ).length;

  const userMap = new Map(users.map((u) => [u.id, u.name]));
  const imageMap = new Map(master.publicImages.map((img) => [img.id, img.label]));
  const scanAnalytics = buildScanAnalytics(
    scanRoleCounts,
    scans24h,
    recentRawLogs,
    since24hMs,
    userMap,
    imageMap
  );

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
  const periodOpeningMigrationBags = bags.filter(
    (b) =>
      b.stockSource === "OPENING_STOCK" &&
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

  const overallPackedBags = bags.filter((b) => b.stockSource !== "OPENING_STOCK");
  const overallDispatchedItems = dispatchItems.filter((di) =>
    isApprovedQc(di.dispatchBatch.qcStatus)
  );
  const overallTotals = {
    packedQty: overallPackedBags.reduce((sum, bag) => sum + bag.qty, 0),
    packedBagsCount: overallPackedBags.length,
    dispatchedQty: overallDispatchedItems.reduce((sum, item) => sum + item.qty, 0),
    dispatchedBagsCount: overallDispatchedItems.length,
    openPoCount: pos.filter((po) => po.status !== "Closed" && po.status !== "Cancelled").length,
    completedPoCount: pos.filter((po) => po.status === "Closed").length,
  };

  const customerSalesMap = new Map<string, {
    customerName: string;
    grossQty: number;
    returnQty: number;
    bags: number;
    poNumbers: Set<string>;
    invoices: Set<string>;
  }>();
  for (const di of periodDispatches) {
    const batch = di.dispatchBatch;
    const customerName = batch.customer?.trim() || "Unknown Customer";
    const current = customerSalesMap.get(customerName) ?? {
      customerName,
      grossQty: 0,
      returnQty: 0,
      bags: 0,
      poNumbers: new Set<string>(),
      invoices: new Set<string>(),
    };
    current.grossQty += di.qty;
    current.bags += 1;
    if (batch.poNumber) current.poNumbers.add(batch.poNumber);
    if (batch.invoice) current.invoices.add(batch.invoice);
    customerSalesMap.set(customerName, current);
  }
  for (const returned of returns) {
    if (returned.returnDate < from || returned.returnDate > to) continue;
    const customerName = returned.originalCustomer?.trim() || "Unknown Customer";
    const current = customerSalesMap.get(customerName);
    if (current) current.returnQty += returned.returnQty;
  }
  const customerSalesRows = Array.from(customerSalesMap.values())
    .map((row) => ({
      customerName: row.customerName,
      grossQty: row.grossQty,
      returnQty: row.returnQty,
      netQty: Math.max(0, row.grossQty - row.returnQty),
      bags: row.bags,
      poCount: row.poNumbers.size,
      invoiceCount: row.invoices.size,
    }))
    .sort((a, b) => b.netQty - a.netQty || a.customerName.localeCompare(b.customerName));

  const availableAsOfTo = bags.filter((b) => {
    if (b.packedDate > to) return false;
    const allocDate = activeDispatchDateByBag.get(b.id);
    if (!allocDate) return true;
    return allocDate > to;
  });

  const availableQty = availableAsOfTo.reduce((s, b) => s + b.qty, 0);

  const openingDate = new Date(`${from}T00:00:00.000Z`);
  openingDate.setUTCDate(openingDate.getUTCDate() - 1);
  const openingDateStr = openingDate.toISOString().slice(0, 10);
  const openingAvailable = bags.filter((b) => {
    if (b.packedDate > openingDateStr) return false;
    const allocDate = activeDispatchDateByBag.get(b.id);
    if (!allocDate) return true;
    return allocDate > openingDateStr;
  });
  const periodReturns = returns.filter(
    (returned) => returned.returnDate >= from && returned.returnDate <= to
  );
  const packingInwardQty = periodBags.reduce((sum, b) => sum + b.qty, 0);
  const openingMigrationInwardQty = periodOpeningMigrationBags.reduce(
    (sum, b) => sum + b.qty,
    0
  );
  const returnInwardQty = periodReturns.reduce(
    (sum, returned) => sum + returned.returnQty,
    0
  );
  const periodStockTransfers = stockTransfers.filter(
    (transfer) => transfer.date >= from && transfer.date <= to
  );
  const stockReport = {
    openingQty: openingAvailable.reduce((sum, b) => sum + b.qty, 0),
    packingInwardQty,
    openingMigrationInwardQty,
    returnInwardQty,
    dispatchOutwardQty: dispatchedQty,
    transferMovementCount: periodStockTransfers.length,
    closingQty: availableQty,
  };

  const counts = {
    safe: 0,
    first: 0,
    second: 0,
    dead: 0,
    expired: 0,
  };

  const expiredBags = [];
  for (const b of availableAsOfTo) {
    const sh = shelfStatusAsOf(b.packedDate, to, rules, false, b.expiryDate);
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
            : b.quality === QC_REJECTED_LABEL
              ? "QC REJECTED"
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
    pendingLabQcCount,
    rejectedLabQcCount,
    pendingDispatchQcCount,
    scanAnalytics,
    to,
    packedQty,
    packedBagsCount: periodBags.length,
    dispatchedQty,
    dispatchedBagsCount: periodDispatches.length,
    availableQty,
    availableBagsCount: availableAsOfTo.length,
    overallTotals,
    shelfCounts: counts,
    expiredBags,
    poSupplyRows,
    customerSalesRows,
    stockReport,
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
    Boolean(approvedDisp),
    bag.expiryDate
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
    expiryDate: bag.expiryDate,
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

export async function getQualityWorkbenchSnapshot() {
  const [bags, attachments, { allocatedByBagId }] = await Promise.all([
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
  type BagRecord = (typeof bags)[number];
  type QualityAttachment = { id: string; fileName: string; sizeBytes: number };

  function toBatchFirst(b: BagRecord) {
    return {
      packedDate: b.packedDate,
      shift: b.shift,
      kiln: b.kiln,
      size: b.size,
      silo: b.silo,
      lot: b.lot,
      packingLot: b.packingLot,
      quality: b.quality,
      qcPurity: b.qcPurity,
      qcBy: b.qcBy,
      qcDate: b.qcDate,
      reQcRequired: b.reQcRequired,
      reQcReason: b.reQcReason,
      previousQuality: b.previousQuality,
      previousQcPurity: b.previousQcPurity,
    };
  }

  const byBatch = new Map<
    string,
    {
      batchId: string;
      batchNo: string;
      allBags: BagRecord[];
      pendingBags: BagRecord[];
      approvedBags: BagRecord[];
      attachment: QualityAttachment | null;
    }
  >();

  for (const b of bags) {
    const key = b.batchId || b.packingLot || b.lot;
    let group = byBatch.get(key);
    if (!group) {
      group = {
        batchId: key,
        batchNo: b.batchNo || b.packingLot || key,
        allBags: [],
        pendingBags: [],
        approvedBags: [],
        attachment: b.qcAttachmentId
          ? attMap.get(b.qcAttachmentId) ?? null
          : null,
      };
      byBatch.set(key, group);
    }

    group.allBags.push(b);
    if (!group.attachment && b.qcAttachmentId) {
      group.attachment = attMap.get(b.qcAttachmentId) ?? null;
    }

    if (b.qualityApproved) {
      group.approvedBags.push(b);
    } else if (b.quality !== QC_REJECTED_LABEL) {
      group.pendingBags.push(b);
    }
  }

  const pendingBatches = Array.from(byBatch.values())
    .filter((g) => g.pendingBags.length > 0)
    .map((g) => {
      const first = g.pendingBags[0];
      return {
        batchId: g.batchId,
        batchNo: g.batchNo,
        approved: false,
        bagsCount: g.pendingBags.length,
        totalBatchBags: g.allBags.length,
        qty: g.pendingBags.reduce((sum, b) => sum + b.qty, 0),
        pendingBarcodes: g.pendingBags.map((b) => b.barcodeNo),
        sampleBarcode: first.barcodeNo,
        first: toBatchFirst(first),
        attachment: g.attachment,
      };
    });

  const approvedBatches = Array.from(byBatch.values())
    .filter((g) => g.pendingBags.length === 0 && g.approvedBags.length > 0)
    .map((g) => {
      const first = g.approvedBags[0];
      return {
        batchId: g.batchId,
        batchNo: g.batchNo,
        approved: true,
        bagsCount: g.approvedBags.length,
        totalBatchBags: g.allBags.length,
        qty: g.approvedBags.reduce((sum, b) => sum + b.qty, 0),
        pendingBarcodes: [] as string[],
        sampleBarcode: first.barcodeNo,
        first: toBatchFirst(first),
        attachment: g.attachment,
      };
    });

  const rejectedBags = bags
    .filter((b) => !b.qualityApproved && b.quality === QC_REJECTED_LABEL)
    .sort((a, b) => b.qcDate.localeCompare(a.qcDate) || a.barcodeNo.localeCompare(b.barcodeNo))
    .map((b) => ({
      id: b.id,
      barcodeNo: b.barcodeNo,
      batchId: b.batchId,
      batchNo: b.batchNo,
      packedDate: b.packedDate,
      kiln: b.kiln,
      size: b.size,
      silo: b.silo,
      qty: b.qty,
      location: b.location,
      packingLot: b.packingLot,
      lot: b.lot,
      qcPurity: b.qcPurity,
      qcBy: b.qcBy,
      qcDate: b.qcDate,
      qcRemarks: b.qcRemarks,
      allocated: allocatedByBagId.has(b.id),
    }));

  const reQcAvailable = bags
    .filter(
      (b) =>
        b.reQcCompletedDate &&
        b.qualityApproved &&
        !allocatedByBagId.has(b.id)
    )
    .map((b) => ({
      id: b.id,
      barcodeNo: b.barcodeNo,
      quality: b.quality,
      lot: b.lot,
      packedDate: b.packedDate,
      size: b.size,
      qty: b.qty,
      location: b.location,
      qcPurity: b.qcPurity,
      reQcCompletedDate: b.reQcCompletedDate,
    }));

  return {
    pendingBatches,
    approvedBatches,
    rejectedBags,
    reQcAvailable,
  };
}
