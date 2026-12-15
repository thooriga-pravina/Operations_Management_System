import type { Prisma } from "@/generated/prisma";
import { prisma } from "@/lib/prisma";
import { normalizeBarcode } from "@/lib/quicklime";
import {
  getPlantYmd,
  normalizeTzOffsetMinutes,
  normalizeYmdPair,
  parseLocalDateRangeBetweenUtc,
  parseLocalDateRangeUtc,
} from "@/lib/scan-request-meta";

export type ScanPreset = "all" | "today" | "yesterday" | "7d" | "date" | "range";
export type ScanRoleFilter = "all" | "public" | "staff";
export type ScanCodeTypeFilter = "all" | "qr" | "barcode";

export interface ScanLogRow {
  id: string;
  barcodeNo: string;
  codeType: string;
  viewerRole: string;
  servedMode: string;
  userName: string | null;
  servedImageLabel: string | null;
  ipHash: string;
  userAgent: string;
  geoCity: string;
  geoRegion: string;
  geoCountry: string;
  scannedAt: string;
  bagPackedDate: string | null;
  bagLot: string | null;
  bagLocation: string | null;
  bagQuality: string | null;
}

export interface ScanLogBagContext {
  barcodeNo: string;
  packedDate: string | null;
  lot: string | null;
  size: string | null;
  quality: string | null;
  qualityApproved: boolean;
  location: string | null;
  totalAllTime: number;
  publicAllTime: number;
  staffAllTime: number;
  uniquePublicIpsAllTime: number;
  latestScannedAt: string | null;
  alertReason: string | null;
}

export interface ScanLogSummary {
  totalScans: number;
  publicScans: number;
  staffScans: number;
  uniqueBags: number;
  uniquePublicIps: number;
  todayTotal: number;
  todayPublic: number;
  todayStaff: number;
  todayDate: string;
}

export interface ScanLogsResponseData {
  logs: ScanLogRow[];
  summary: ScanLogSummary;
  bagContext: ScanLogBagContext | null;
  multiIpBarcodes: string[];
  appliedFilters: {
    bag: string;
    scanPreset: ScanPreset;
    scanDate: string;
    scanFrom: string;
    scanTo: string;
    packedDate: string;
    packedFrom: string;
    packedTo: string;
    role: ScanRoleFilter;
    codeType: ScanCodeTypeFilter;
    q: string;
    tzOffset: number;
  };
}

export interface QueryScanLogsInput {
  bag?: string | null;
  scanPreset?: string | null;
  scanDate?: string | null;
  scanFrom?: string | null;
  scanTo?: string | null;
  packedDate?: string | null;
  packedFrom?: string | null;
  packedTo?: string | null;
  role?: string | null;
  codeType?: string | null;
  q?: string | null;
  tzOffset?: number | string | null;
}

function normalizeBagFilter(raw?: string | null): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  return normalizeBarcode(trimmed) || trimmed.toUpperCase();
}

function normalizePreset(
  rawPreset?: string | null,
  rawScanDate?: string | null,
  rawScanFrom?: string | null,
  rawScanTo?: string | null
): { scanPreset: ScanPreset; scanFrom: string; scanTo: string } {
  const pair = normalizeYmdPair(rawScanFrom, rawScanTo, rawScanDate);
  const presetLower = (rawPreset ?? "").trim().toLowerCase();

  if (presetLower === "today") return { scanPreset: "today", scanFrom: "", scanTo: "" };
  if (presetLower === "yesterday") {
    return { scanPreset: "yesterday", scanFrom: "", scanTo: "" };
  }
  if (presetLower === "7d") return { scanPreset: "7d", scanFrom: "", scanTo: "" };
  if (presetLower === "all") return { scanPreset: "all", scanFrom: "", scanTo: "" };
  if (pair) {
    return {
      scanPreset: pair.from === pair.to ? "date" : "range",
      scanFrom: pair.from,
      scanTo: pair.to,
    };
  }
  return { scanPreset: "all", scanFrom: "", scanTo: "" };
}

function normalizeRole(raw?: string | null): ScanRoleFilter {
  const val = (raw ?? "").trim().toLowerCase();
  if (val === "public" || val === "staff") return val;
  return "all";
}

function normalizeCodeType(raw?: string | null): ScanCodeTypeFilter {
  const val = (raw ?? "").trim().toLowerCase();
  if (val === "qr" || val === "barcode") return val;
  return "all";
}

function sumRoleCounts(
  rows: Array<{ viewerRole: string; _count: { _all: number } }>
) {
  let publicScans = 0;
  let staffScans = 0;
  let totalScans = 0;
  for (const row of rows) {
    totalScans += row._count._all;
    if (row.viewerRole === "public") publicScans += row._count._all;
    else if (row.viewerRole === "staff") staffScans += row._count._all;
  }
  return { totalScans, publicScans, staffScans };
}

export async function queryScanLogs(
  input: QueryScanLogsInput
): Promise<ScanLogsResponseData> {
  const tzOffset = normalizeTzOffsetMinutes(input.tzOffset);
  const todayDate = getPlantYmd(tzOffset, 0);
  const yesterdayDate = getPlantYmd(tzOffset, 1);
  const sevenDaysStartDate = getPlantYmd(tzOffset, 6);

  const bag = normalizeBagFilter(input.bag);
  const { scanPreset, scanFrom, scanTo } = normalizePreset(
    input.scanPreset,
    input.scanDate,
    input.scanFrom,
    input.scanTo
  );
  const packedPair = normalizeYmdPair(
    input.packedFrom,
    input.packedTo,
    input.packedDate
  );
  const packedFrom = packedPair?.from ?? "";
  const packedTo = packedPair?.to ?? "";
  const packedDate = packedPair && packedFrom === packedTo ? packedFrom : "";
  const role = normalizeRole(input.role);
  const codeType = normalizeCodeType(input.codeType);
  const q = (input.q ?? "").trim();

  const conditions: Prisma.ScanLogWhereInput[] = [];

  if (bag) {
    conditions.push({ barcodeNo: bag });
  }
  if (role !== "all") {
    conditions.push({ viewerRole: role });
  }
  if (codeType !== "all") {
    conditions.push({ codeType });
  }
  if (packedPair) {
    conditions.push({
      bag: {
        is:
          packedFrom === packedTo
            ? { packedDate: packedFrom }
            : { packedDate: { gte: packedFrom, lte: packedTo } },
      },
    });
  }

  let scanRange: { gte: Date; lt: Date } | null = null;
  let effectiveScanFrom = scanFrom;
  let effectiveScanTo = scanTo;
  if (scanPreset === "today") {
    scanRange = parseLocalDateRangeUtc(todayDate, tzOffset, 1);
    effectiveScanFrom = todayDate;
    effectiveScanTo = todayDate;
  } else if (scanPreset === "yesterday") {
    scanRange = parseLocalDateRangeUtc(yesterdayDate, tzOffset, 1);
    effectiveScanFrom = yesterdayDate;
    effectiveScanTo = yesterdayDate;
  } else if (scanPreset === "7d") {
    scanRange = parseLocalDateRangeUtc(sevenDaysStartDate, tzOffset, 7);
    effectiveScanFrom = sevenDaysStartDate;
    effectiveScanTo = todayDate;
  } else if ((scanPreset === "date" || scanPreset === "range") && scanFrom && scanTo) {
    const between = parseLocalDateRangeBetweenUtc(scanFrom, scanTo, tzOffset);
    if (between) {
      scanRange = { gte: between.gte, lt: between.lt };
      effectiveScanFrom = between.from;
      effectiveScanTo = between.to;
    }
  }
  if (scanRange) {
    conditions.push({ scannedAt: scanRange });
  }

  if (q) {
    const normalizedQ = normalizeBarcode(q);
    const orList: Prisma.ScanLogWhereInput[] = [
      { barcodeNo: { contains: q, mode: "insensitive" } },
      { ipHash: { contains: q, mode: "insensitive" } },
      { geoCity: { contains: q, mode: "insensitive" } },
      { geoRegion: { contains: q, mode: "insensitive" } },
      { geoCountry: { contains: q, mode: "insensitive" } },
      { servedMode: { contains: q, mode: "insensitive" } },
      { userAgent: { contains: q, mode: "insensitive" } },
      { user: { is: { name: { contains: q, mode: "insensitive" } } } },
      { servedImage: { is: { label: { contains: q, mode: "insensitive" } } } },
    ];
    if (normalizedQ && normalizedQ !== q.toUpperCase()) {
      orList.push({ barcodeNo: normalizedQ });
    }
    conditions.push({ OR: orList });
  }

  const where: Prisma.ScanLogWhereInput =
    conditions.length > 0 ? { AND: conditions } : {};

  const todayRange = parseLocalDateRangeUtc(todayDate, tzOffset, 1);

  const [
    rawLogs,
    filteredRoleCounts,
    uniqueBagGroups,
    uniquePublicIpGroups,
    todayRoleCounts,
    bagRecord,
    bagAllRoleCounts,
    bagPublicIpGroups,
    bagLatestScan,
  ] = await Promise.all([
    prisma.scanLog.findMany({
      where,
      orderBy: { scannedAt: "desc" },
      take: 250,
      include: {
        user: { select: { name: true } },
        servedImage: { select: { label: true } },
        bag: {
          select: {
            packedDate: true,
            lot: true,
            location: true,
            quality: true,
          },
        },
      },
    }),
    prisma.scanLog.groupBy({
      by: ["viewerRole"],
      where,
      _count: { _all: true },
    }),
    prisma.scanLog.groupBy({
      by: ["barcodeNo"],
      where: { AND: [...conditions, { barcodeNo: { not: "" } }] },
    }),
    prisma.scanLog.groupBy({
      by: ["ipHash"],
      where: {
        AND: [
          ...conditions,
          { viewerRole: "public" },
          { ipHash: { not: "" } },
        ],
      },
    }),
    prisma.scanLog.groupBy({
      by: ["viewerRole"],
      where: todayRange ? { scannedAt: todayRange } : undefined,
      _count: { _all: true },
    }),
    bag
      ? prisma.bag.findUnique({
          where: { barcodeNo: bag },
          select: {
            barcodeNo: true,
            packedDate: true,
            lot: true,
            size: true,
            quality: true,
            qualityApproved: true,
            location: true,
          },
        })
      : Promise.resolve(null),
    bag
      ? prisma.scanLog.groupBy({
          by: ["viewerRole"],
          where: { barcodeNo: bag },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    bag
      ? prisma.scanLog.groupBy({
          by: ["ipHash"],
          where: {
            barcodeNo: bag,
            viewerRole: "public",
            ipHash: { not: "" },
          },
        })
      : Promise.resolve([]),
    bag
      ? prisma.scanLog.findFirst({
          where: { barcodeNo: bag },
          orderBy: { scannedAt: "desc" },
          select: { scannedAt: true },
        })
      : Promise.resolve(null),
  ]);

  const distinctBarcodes = Array.from(
    new Set(rawLogs.map((r) => r.barcodeNo).filter(Boolean))
  );
  const multiIpBarcodes: string[] = [];
  if (distinctBarcodes.length > 0) {
    const barcodeIpPairs = await prisma.scanLog.findMany({
      where: {
        viewerRole: "public",
        ipHash: { not: "" },
        barcodeNo: { in: distinctBarcodes },
      },
      distinct: ["barcodeNo", "ipHash"],
      select: { barcodeNo: true },
    });
    const counts = new Map<string, number>();
    for (const pair of barcodeIpPairs) {
      counts.set(pair.barcodeNo, (counts.get(pair.barcodeNo) ?? 0) + 1);
    }
    for (const [code, count] of counts.entries()) {
      if (count >= 3) multiIpBarcodes.push(code);
    }
  }

  const filteredTotals = sumRoleCounts(filteredRoleCounts);
  const todayTotals = sumRoleCounts(todayRoleCounts);

  let bagContext: ScanLogBagContext | null = null;
  if (bag) {
    const allTime = sumRoleCounts(bagAllRoleCounts);
    const uniqueIps = bagPublicIpGroups.length;
    let alertReason: string | null = null;
    if (uniqueIps >= 3) {
      alertReason = `Multi-device QR scan (${uniqueIps} IPs)`;
    } else if (allTime.publicScans >= 5) {
      alertReason = `High public scan burst (${allTime.publicScans}x)`;
    }
    bagContext = {
      barcodeNo: bagRecord?.barcodeNo ?? bag,
      packedDate: bagRecord?.packedDate ?? null,
      lot: bagRecord?.lot ?? null,
      size: bagRecord?.size ?? null,
      quality: bagRecord?.quality ?? null,
      qualityApproved: bagRecord?.qualityApproved ?? false,
      location: bagRecord?.location ?? null,
      totalAllTime: allTime.totalScans,
      publicAllTime: allTime.publicScans,
      staffAllTime: allTime.staffScans,
      uniquePublicIpsAllTime: uniqueIps,
      latestScannedAt: bagLatestScan?.scannedAt.toISOString() ?? null,
      alertReason,
    };
  }

  return {
    logs: rawLogs.map((log) => ({
      id: log.id,
      barcodeNo: log.barcodeNo,
      codeType: log.codeType,
      viewerRole: log.viewerRole,
      servedMode: log.servedMode,
      userName: log.user?.name ?? null,
      servedImageLabel: log.servedImage?.label ?? null,
      ipHash: log.ipHash,
      userAgent: log.userAgent,
      geoCity: log.geoCity,
      geoRegion: log.geoRegion,
      geoCountry: log.geoCountry,
      scannedAt: log.scannedAt.toISOString(),
      bagPackedDate: log.bag?.packedDate ?? null,
      bagLot: log.bag?.lot ?? null,
      bagLocation: log.bag?.location ?? null,
      bagQuality: log.bag?.quality ?? null,
    })),
    summary: {
      totalScans: filteredTotals.totalScans,
      publicScans: filteredTotals.publicScans,
      staffScans: filteredTotals.staffScans,
      uniqueBags: uniqueBagGroups.length,
      uniquePublicIps: uniquePublicIpGroups.length,
      todayTotal: todayTotals.totalScans,
      todayPublic: todayTotals.publicScans,
      todayStaff: todayTotals.staffScans,
      todayDate,
    },
    bagContext,
    multiIpBarcodes,
    appliedFilters: {
      bag,
      scanPreset,
      scanDate:
        scanPreset === "date" && effectiveScanFrom === effectiveScanTo
          ? effectiveScanFrom
          : scanPreset === "today"
            ? todayDate
            : scanPreset === "yesterday"
              ? yesterdayDate
              : "",
      scanFrom: effectiveScanFrom,
      scanTo: effectiveScanTo,
      packedDate,
      packedFrom,
      packedTo,
      role,
      codeType,
      q,
      tzOffset,
    },
  };
}
