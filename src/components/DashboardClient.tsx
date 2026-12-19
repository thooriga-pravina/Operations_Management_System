"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Download,
  EyeOff,
  FlaskConical,
  MapPin,
  PackageCheck,
  Printer,
  QrCode,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Truck,
  X,
} from "lucide-react";
import { fmtDateGB } from "@/lib/quicklime";
import {
  formatGeoLocation,
  parseReadableDevice,
} from "@/lib/scan-request-meta";
import { BagLabelModal, type LabelBagInfo } from "@/components/BagLabelModal";
import {
  KpiCard,
  PageHeader,
  ProgressBar,
  StatusBadge,
  SurfaceCard,
  ui,
} from "@/components/ui";

export interface ScanAnalyticsTopBag {
  barcodeNo: string;
  totalScans: number;
  publicScans: number;
  staffScans: number;
  uniqueIpCount: number;
  lastScannedAt: string;
  alertReason: string | null;
}

export interface ScanAnalyticsRecentRow {
  id: string;
  barcodeNo: string;
  codeType: string;
  viewerRole: string;
  servedMode: string;
  userName: string | null;
  servedImageLabel: string | null;
  ipHash: string | null;
  userAgent?: string;
  geoCity?: string;
  geoRegion?: string;
  geoCountry?: string;
  scannedAt: string;
}

export interface ScanAnalyticsSummary {
  totalScans: number;
  publicScans: number;
  staffScans: number;
  scans24h: number;
  uniquePublicIps24h: number;
  topBags: ScanAnalyticsTopBag[];
  recentScans: ScanAnalyticsRecentRow[];
}

export interface DashboardSnapshot {
  mode: "date" | "month";
  from: string;
  to: string;
  pendingLabQcCount?: number;
  rejectedLabQcCount?: number;
  pendingDispatchQcCount?: number;
  scanAnalytics?: ScanAnalyticsSummary;
  packedQty: number;
  packedBagsCount: number;
  dispatchedQty: number;
  dispatchedBagsCount: number;
  availableQty: number;
  availableBagsCount: number;
  overallTotals?: {
    packedQty: number;
    packedBagsCount: number;
    dispatchedQty: number;
    dispatchedBagsCount: number;
    openPoCount: number;
    completedPoCount: number;
  };
  shelfCounts: {
    safe: number;
    first: number;
    second: number;
    dead: number;
    expired: number;
  };
  expiredBags: Array<{
    id: string;
    barcodeNo: string;
    qrToken: string;
    lot: string;
    packedDate: string;
    shift: string;
    kiln: string;
    screen: string;
    size: string;
    silo: string;
    qty: number;
    quality: string;
    qcPurity: number | null;
    qcBy: string;
    location: string;
    shelfEnd: string;
    daysExpired: number;
  }>;
  poSupplyRows: Array<{
    id: string;
    poDate: string;
    poReceivedDate: string;
    poApprovedDate: string;
    customerName: string;
    poNumber: string;
    revCount: number;
    size: string;
    quality: string;
    qty: number;
    approved: number;
    pending: number;
    balance: number;
    dueDate: string;
    status: string;
  }>;
  customerSalesRows?: Array<{
    customerName: string;
    grossQty: number;
    returnQty: number;
    netQty: number;
    bags: number;
    poCount: number;
    invoiceCount: number;
  }>;
  stockReport?: {
    openingQty: number;
    packingInwardQty: number;
    openingMigrationInwardQty: number;
    returnInwardQty: number;
    dispatchOutwardQty: number;
    transferMovementCount: number;
    closingQty: number;
  };
  puritySummary: Array<{
    quality: string;
    rows: Array<{ size: string; bags: number; qty: number }>;
    totalBags: number;
    totalQty: number;
  }>;
  storageSummary: Array<{
    location: string;
    rows: Array<{ size: string; bags: number; qty: number }>;
    totalBags: number;
    totalQty: number;
  }>;
}

function OperationsAlertBar({
  pendingLabQcCount = 0,
  rejectedLabQcCount = 0,
  pendingDispatchQcCount = 0,
  alertBagsCount = 0,
}: {
  pendingLabQcCount?: number;
  rejectedLabQcCount?: number;
  pendingDispatchQcCount?: number;
  alertBagsCount?: number;
}) {
  if (
    pendingLabQcCount === 0 &&
    rejectedLabQcCount === 0 &&
    pendingDispatchQcCount === 0 &&
    alertBagsCount === 0
  ) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/70 px-4 py-2.5 text-xs">
      <span className="font-semibold text-amber-900">Action Queue:</span>
      {pendingLabQcCount > 0 && (
        <Link
          href="/quality"
          className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-white px-3 py-1 font-semibold text-amber-800 transition hover:bg-amber-100"
        >
          <FlaskConical className="h-3.5 w-3.5" />
          Pending Lab QC: {pendingLabQcCount} bag(s)
          <ArrowRight className="h-3 w-3" />
        </Link>
      )}
      {rejectedLabQcCount > 0 && (
        <Link
          href="/quality"
          className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-white px-3 py-1 font-semibold text-rose-700 transition hover:bg-rose-50"
        >
          <FlaskConical className="h-3.5 w-3.5" />
          Lab QC Rejected: {rejectedLabQcCount} bag(s)
          <ArrowRight className="h-3 w-3" />
        </Link>
      )}
      {pendingDispatchQcCount > 0 && (
        <Link
          href="/dispatch-qc"
          className="inline-flex items-center gap-1.5 rounded-full border border-teal-300 bg-white px-3 py-1 font-semibold text-teal-800 transition hover:bg-teal-50"
        >
          <Truck className="h-3.5 w-3.5" />
          Pending Gate QC: {pendingDispatchQcCount} truck(s)
          <ArrowRight className="h-3 w-3" />
        </Link>
      )}
    </div>
  );
}

function ScanAnalyticsSection({
  scanAnalytics,
}: {
  scanAnalytics?: ScanAnalyticsSummary;
}) {
  const stats: ScanAnalyticsSummary = scanAnalytics ?? {
    totalScans: 0,
    publicScans: 0,
    staffScans: 0,
    scans24h: 0,
    uniquePublicIps24h: 0,
    topBags: [],
    recentScans: [],
  };
  const flaggedCount = stats.topBags.filter((b) => Boolean(b.alertReason)).length;

  return (
    <div id="scan-analytics">
      <SurfaceCard
        title="QR Scan Analytics & Counterfeit Watch"
        subtitle="Customer public QR verifications vs. internal traceability traces & multi-device anomaly signals"
        action={
          <span className={ui.btnSecondary}>
            Audit views unavailable
          </span>
        }
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3">
            <div className="text-[11px] font-medium text-zinc-500">
              Total Logged Scans
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-zinc-950">
              {stats.totalScans}
            </div>
          </div>
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3">
            <div className="flex items-center gap-1 text-[11px] font-medium text-amber-800">
              <EyeOff className="h-3 w-3" />
              Customer Public QR
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-amber-900">
              {stats.publicScans}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3">
            <div className="flex items-center gap-1 text-[11px] font-medium text-emerald-800">
              <ShieldCheck className="h-3 w-3" />
              Staff Factory Traces
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-emerald-900">
              {stats.staffScans}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3">
            <div className="flex items-center justify-between text-[11px] font-medium text-zinc-500">
              <span>Scans (24h)</span>
              {flaggedCount > 0 && (
                <StatusBadge tone="rose">{flaggedCount} Alert</StatusBadge>
              )}
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="font-mono text-xl font-bold text-zinc-950">
                {stats.scans24h}
              </span>
              <span className="text-[11px] text-zinc-500">
                {stats.uniquePublicIps24h} unique IPs
              </span>
            </div>
          </div>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div>
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-zinc-900">
              <span>Top Scanned Bags &amp; Anomaly Status</span>
              <span className="text-[11px] font-normal text-zinc-400">
                Flags &ge;3 public IPs or &ge;5 public scans
              </span>
            </div>
            {stats.topBags.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-200 py-6 text-center text-xs text-zinc-400">
                No QR or barcode scans recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200/80 bg-white">
                {stats.topBags.map((bag) => (
                  <Link
                    key={bag.barcodeNo}
                    href="#scan-analytics"
                    className="group flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs transition hover:bg-teal-50/40"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-teal-700 group-hover:underline">
                          {bag.barcodeNo}
                        </span>
                        <span className="text-[11px] font-medium text-teal-700/80 opacity-85 group-hover:opacity-100">
                          View {bag.totalScans} scan(s) &rarr;
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {bag.publicScans} public &bull; {bag.staffScans} staff &bull;{" "}
                        {bag.uniqueIpCount} client IP(s)
                      </div>
                    </div>
                    {bag.alertReason ? (
                      <StatusBadge tone="rose">
                        <ShieldAlert className="mr-1 h-3 w-3" />
                        {bag.alertReason}
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone="emerald">
                        {bag.totalScans} scan(s)
                      </StatusBadge>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-zinc-900">
              <span>Recent Live Scan Feed</span>
              <Link
                href="/scanner"
                className="text-[11px] font-medium text-teal-700 hover:underline"
              >
                Open Scanner &rarr;
              </Link>
            </div>
            {stats.recentScans.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-200 py-6 text-center text-xs text-zinc-400">
                Scan any customer QR URL or plant barcode to view live telemetry.
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200/80 bg-white">
                {stats.recentScans.map((row) => {
                  const device = parseReadableDevice(row.userAgent || "");
                  const geo = formatGeoLocation(
                    row.geoCity,
                    row.geoRegion,
                    row.geoCountry
                  );
                  return (
                    <div
                      key={row.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Link
                            href="#scan-analytics"
                            className="font-mono font-bold text-teal-700 hover:underline"
                          >
                            {row.barcodeNo || "-"}
                          </Link>
                          <StatusBadge
                            tone={row.viewerRole === "staff" ? "emerald" : "amber"}
                          >
                            {row.viewerRole === "staff" ? "Staff" : "Outsider"}
                          </StatusBadge>
                        </div>
                        <div className="truncate text-[11px] text-zinc-500">
                          {row.viewerRole === "staff"
                            ? `${row.userName || "Staff"} • Full Trace`
                            : `${row.servedMode || "public"}${row.servedImageLabel ? ` • ${row.servedImageLabel}` : ""}`}
                        </div>
                        {(device.category !== "unknown" || geo.hasGeo) && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                            {device.category !== "unknown" && (
                              <span className="inline-flex items-center gap-1">
                                <Smartphone className="h-2.5 w-2.5" />
                                {device.label}
                              </span>
                            )}
                            {geo.hasGeo && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-2.5 w-2.5" />
                                {geo.label}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="shrink-0 text-right font-mono text-[10px] text-zinc-400">
                        {new Intl.DateTimeFormat("en-GB", {
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: true,
                          timeZone: "Asia/Kolkata",
                        }).format(new Date(row.scannedAt))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </SurfaceCard>
    </div>
  );
}

export function DashboardClient({
  initialData,
  initialDate,
  initialMonth,
}: {
  initialData: DashboardSnapshot;
  initialDate: string;
  initialMonth: string;
}) {
  const [data, setData] = useState<DashboardSnapshot>(initialData);
  const [mode, setMode] = useState<"date" | "month">(initialData.mode);
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [selectedMonth, setSelectedMonth] = useState(initialMonth);
  const [loading, setLoading] = useState(false);
  const [dashboardTab, setDashboardTab] = useState<"overview" | "customer-sales" | "stock-reports">("overview");
  const [poFilter, setPoFilter] = useState<"all" | "open" | "completed">("all");
  const [expiredModalOpen, setExpiredModalOpen] = useState(false);
  const [labelBag, setLabelBag] = useState<LabelBagInfo | null>(null);

  async function refresh(
    nextMode: "date" | "month",
    nextDate: string,
    nextMonth: string
  ) {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/dashboard?mode=${nextMode}&date=${encodeURIComponent(nextDate)}&month=${encodeURIComponent(nextMonth)}`
      );
      if (res.ok) {
        const json = (await res.json()) as DashboardSnapshot;
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }

  function exportCustomerSalesCsv() {
    const rows = data.customerSalesRows ?? [];
    if (!rows.length) return;
    const headers = ["Customer", "Gross Sales (MT)", "Returned (MT)", "Net Sales (MT)", "Bags", "PO Count", "Invoice Count"];
    const lines = [
      headers.join(","),
      ...rows.map((row) =>
        [row.customerName, row.grossQty.toFixed(3), row.returnQty.toFixed(3), row.netQty.toFixed(3), row.bags, row.poCount, row.invoiceCount]
          .map((value) => `"${String(value).replace(/"/g, '""')}"`)
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `customer_sales_${data.to}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function exportStockReportCsv() {
    const stock = data.stockReport;
    if (!stock) return;
    const rows = [
      ["Opening Stock (MT)", stock.openingQty.toFixed(3)],
      ["Production Packing Inward (MT)", stock.packingInwardQty.toFixed(3)],
      ["Opening Migration Inward (MT)", stock.openingMigrationInwardQty.toFixed(3)],
      ["Customer Returns Inward (MT)", stock.returnInwardQty.toFixed(3)],
      ["Approved Dispatch Outward (MT)", stock.dispatchOutwardQty.toFixed(3)],
      ["Stock Transfers", String(stock.transferMovementCount)],
      ["Closing Stock (MT)", stock.closingQty.toFixed(3)],
    ];
    const lines = rows.map((row) =>
      row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(",")
    );
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `stock_report_${data.to}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function exportExpiredCsv() {
    if (!data.expiredBags.length) return;
    const headers = [
      "Barcode No.",
      "Lot No.",
      "Packed Date",
      "Shift",
      "Kiln",
      "Screen",
      "Size",
      "Silo",
      "Qty MT",
      "Quality / QC",
      "Purity",
      "QC By",
      "Storage Location",
      "Shelf End",
      "Days Expired",
    ];
    const lines = [
      headers.join(","),
      ...data.expiredBags.map((b) =>
        [
          b.barcodeNo,
          b.lot,
          b.packedDate,
          b.shift,
          b.kiln,
          b.screen,
          b.size,
          b.silo,
          b.qty.toFixed(3),
          b.quality,
          b.qcPurity ?? "",
          b.qcBy,
          b.location,
          b.shelfEnd,
          b.daysExpired,
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `expired_stock_${data.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const periodLabel =
    mode === "date"
      ? `Daily Operations — ${fmtDateGB(data.to)}`
      : `Monthly Operations — ${new Date(`${selectedMonth}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}`;

  const sc = data.shelfCounts;
  const totalShelf = Math.max(
    1,
    sc.safe + sc.first + sc.second + sc.dead + sc.expired
  );
  const pct = (n: number) => `${Math.round((n / totalShelf) * 100)}%`;

  const totalPurityMt = useMemo(
    () => Math.max(0.001, data.puritySummary.reduce((s, p) => s + p.totalQty, 0)),
    [data.puritySummary]
  );

  const totalLocationMt = useMemo(
    () =>
      Math.max(0.001, data.storageSummary.reduce((s, l) => s + l.totalQty, 0)),
    [data.storageSummary]
  );

  const filteredPOs = useMemo(() => {
    return data.poSupplyRows.filter((po) => {
      if (poFilter === "open") {
        return po.status !== "Completed" && po.status !== "Cancelled";
      }
      if (poFilter === "completed") {
        return po.status === "Completed" || po.status === "Over Supplied";
      }
      return true;
    });
  }, [data.poSupplyRows, poFilter]);

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        eyebrow="Command Center"
        title={dashboardTab === "overview" ? "Operations Overview" : periodLabel}
        description={
          dashboardTab === "overview"
            ? `Live overall plant position as on ${fmtDateGB(data.to)}. Stock, dispatch, and PO totals are all-time totals.`
            : `Period throughput & FIFO closing stock as on ${fmtDateGB(data.to)}. Opening-stock migration is counted in closing inventory and aging checks.`
        }
        actions={
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            {dashboardTab === "overview" ? (
              <StatusBadge tone="teal">Live Snapshot</StatusBadge>
            ) : (
            <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-1">
              {(["date", "month"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    void refresh(m, selectedDate, selectedMonth);
                  }}
                  className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:flex-none sm:px-3 sm:py-1 ${
                    mode === m
                      ? "bg-zinc-900 text-white"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  {m === "date" ? "Daily" : "Monthly"}
                </button>
              ))}
            </div>
            )}

            {dashboardTab !== "overview" && (mode === "date" ? (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  const v = e.target.value;
                  setSelectedDate(v);
                  void refresh("date", v, selectedMonth);
                }}
                className="min-h-[40px] w-full rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-sm font-medium text-zinc-800 outline-none focus:border-teal-600 sm:min-h-0 sm:w-auto sm:px-3 sm:text-xs"
              />
            ) : (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => {
                  const v = e.target.value;
                  setSelectedMonth(v);
                  void refresh("month", selectedDate, v);
                }}
                className="min-h-[40px] w-full rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-sm font-medium text-zinc-800 outline-none focus:border-teal-600 sm:min-h-0 sm:w-auto sm:px-3 sm:text-xs"
              />
            ))}

            <Link href="/packing" className={ui.btnSecondary}>
              <PackageCheck className="h-3.5 w-3.5" />
              Pack Batch
            </Link>
            <Link href="/scanner" className={ui.btnTeal}>
              <ScanLine className="h-3.5 w-3.5" />
              Scan Code
            </Link>
          </div>
        }
      />

      {loading && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-3 py-2 text-xs font-medium text-teal-800">
          Refreshing snapshot for selected period...
        </div>
      )}

      <div className="border-b border-zinc-200 print:hidden">
        <div className="flex items-end gap-6">
          {(
            [
              ["overview", "Overview"],
              ["customer-sales", "Customer Sales"],
              ["stock-reports", "Stock Reports"],
            ] as const
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => setDashboardTab(tab)}
              className={`border-b-2 px-1 pb-2.5 pt-1 text-sm font-bold transition ${
                dashboardTab === tab
                  ? "border-teal-700 text-teal-800"
                  : "border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {dashboardTab === "customer-sales" ? (
        <div className="space-y-4">
          <SurfaceCard
            title="Customer Sales Report"
            subtitle={`Approved sales for ${mode === "date" ? fmtDateGB(data.to) : periodLabel.replace("Monthly Operations — ", "")}`}
            action={
              <button
                type="button"
                onClick={exportCustomerSalesCsv}
                disabled={!(data.customerSalesRows?.length)}
                className={ui.btnSecondary}
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            }
          >
            {(data.customerSalesRows?.length ?? 0) === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-200 py-10 text-center text-xs text-zinc-500">
                No approved customer sales in this period.
              </div>
            ) : (
              <div className={`overflow-x-auto ${ui.tableWrap}`}>
                <table className="w-full min-w-[620px] text-left">
                  <thead className={ui.thead}>
                    <tr>
                      <th className={ui.th}>Customer</th>
                      <th className={ui.th}>Gross Sales</th>
                      <th className={ui.th}>Returns</th>
                      <th className={ui.th}>Net Sales</th>
                      <th className={ui.th}>Bags Sold</th>
                      <th className={ui.th}>PO / Invoices</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.customerSalesRows ?? []).map((row) => (
                      <tr key={row.customerName} className={ui.tr}>
                        <td className={ui.td}>
                          <div className="font-semibold text-zinc-950">{row.customerName}</div>
                        </td>
                        <td className={ui.td}>
                          <span className="font-mono font-bold text-zinc-950">{row.grossQty.toFixed(3)} MT</span>
                        </td>
                        <td className={ui.td}>{row.returnQty.toFixed(3)} MT</td>
                        <td className={ui.td}>
                          <span className="font-mono font-bold text-teal-800">{row.netQty.toFixed(3)} MT</span>
                        </td>
                        <td className={ui.td}>{row.bags}</td>
                        <td className={ui.td}>{row.poCount} / {row.invoiceCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SurfaceCard>
        </div>
      ) : dashboardTab === "stock-reports" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Opening Stock", data.stockReport?.openingQty ?? 0, "zinc"],
              ["Packing Inward", data.stockReport?.packingInwardQty ?? 0, "teal"],
              ["Approved Dispatch Out", data.stockReport?.dispatchOutwardQty ?? 0, "emerald"],
              ["Closing Stock", data.stockReport?.closingQty ?? 0, "amber"],
            ].map(([label, value, tone]) => (
              <div key={String(label)} className="rounded-2xl border border-zinc-200 bg-white p-4">
                <div className="text-[11px] font-semibold text-zinc-500">{label}</div>
                <div className="mt-1 font-mono text-xl font-bold text-zinc-950">{Number(value).toFixed(3)} MT</div>
              </div>
            ))}
          </div>
          <SurfaceCard
            title="Stock Period Report"
            subtitle={`Movement summary for ${mode === "date" ? fmtDateGB(data.to) : periodLabel.replace("Monthly Operations — ", "")}`}
            action={
              <button type="button" onClick={exportStockReportCsv} className={ui.btnSecondary}>
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            }
          >
            <div className={`overflow-x-auto ${ui.tableWrap}`}>
              <table className="w-full min-w-[620px] text-left">
                <thead className={ui.thead}><tr><th className={ui.th}>Movement</th><th className={ui.th}>Quantity</th></tr></thead>
                <tbody>
                  {[
                    ["Opening Stock", data.stockReport?.openingQty ?? 0],
                    ["Production Packing Inward", data.stockReport?.packingInwardQty ?? 0],
                    ["Opening Migration Inward", data.stockReport?.openingMigrationInwardQty ?? 0],
                    ["Customer Returns Inward", data.stockReport?.returnInwardQty ?? 0],
                    ["Approved Dispatch Outward", data.stockReport?.dispatchOutwardQty ?? 0],
                    ["Stock Transfer Movements", data.stockReport?.transferMovementCount ?? 0],
                    ["Closing Stock", data.stockReport?.closingQty ?? 0],
                  ].map(([label, value]) => (
                    <tr key={String(label)} className={ui.tr}>
                      <td className={ui.td}><span className="font-semibold text-zinc-900">{label}</span></td>
                      <td className={ui.td}>
                        <span className="font-mono font-bold text-zinc-950">
                          {String(label).includes("Transfer") ? `${value} movement(s)` : `${Number(value).toFixed(3)} MT`}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
                <div className="text-[11px] font-semibold text-zinc-500">Location-wise Closing Stock</div>
                <div className="mt-2 space-y-2">
                  {data.storageSummary.map((location) => (
                    <div key={location.location} className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-zinc-700">{location.location}</span>
                      <span className="font-mono font-bold text-zinc-950">{location.totalQty.toFixed(3)} MT</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
                <div className="text-[11px] font-semibold text-zinc-500">Quality-wise Closing Stock</div>
                <div className="mt-2 space-y-2">
                  {data.puritySummary.map((quality) => (
                    <div key={quality.quality} className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-zinc-700">{quality.quality}</span>
                      <span className="font-mono font-bold text-zinc-950">{quality.totalQty.toFixed(3)} MT</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </SurfaceCard>
        </div>
      ) : (
        <> 
      {/* Guided 4-Step Quick Workflow Launchpad */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            step: "Step 1",
            title: "Create QR & Barcodes",
            sub: "Print pool or edit public image",
            href: "/barcodes",
            icon: QrCode,
          },
          {
            step: "Step 2",
            title: "Pack Jumbo Bags",
            sub: "Log weights onto barcodes",
            href: "/packing",
            icon: PackageCheck,
          },
          {
            step: "Step 3",
            title: "Lab Quality QC",
            sub: "Approve CaO purity & lots",
            href: "/quality",
            icon: FlaskConical,
          },
          {
            step: "Step 4",
            title: "Truck Dispatch",
            sub: "FIFO load & gate release",
            href: "/dispatch",
            icon: Truck,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.href}
              href={card.href}
              className="group flex items-center justify-between rounded-2xl border border-zinc-200/85 bg-white p-3.5 transition hover:border-teal-400 hover:shadow-xs"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 transition group-hover:bg-teal-700 group-hover:text-white">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    {card.step}
                  </div>
                  <div className="text-xs font-bold text-zinc-950">
                    {card.title}
                  </div>
                  <div className="text-[11px] text-zinc-500">{card.sub}</div>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-zinc-300 transition group-hover:translate-x-0.5 group-hover:text-teal-700" />
            </Link>
          );
        })}
      </div>

      {/* Pending QC & Counterfeit Alert Strip */}
      <OperationsAlertBar
        pendingLabQcCount={data.pendingLabQcCount}
        rejectedLabQcCount={data.rejectedLabQcCount}
        pendingDispatchQcCount={data.pendingDispatchQcCount}
        alertBagsCount={
          data.scanAnalytics?.topBags.filter((b) => Boolean(b.alertReason))
            .length ?? 0
        }
      />

      {/* Top KPI Row */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
        <KpiCard
          label={dashboardTab === "overview" ? "Total Packed Volume" : "Packed Volume (Period)"}
          value={`${(dashboardTab === "overview" ? data.overallTotals?.packedQty : data.packedQty) ?? 0 >= 0 ? ((dashboardTab === "overview" ? data.overallTotals?.packedQty : data.packedQty) ?? 0).toFixed(3) : "0.000"} MT`}
          sublabel={`${dashboardTab === "overview" ? data.overallTotals?.packedBagsCount ?? 0 : data.packedBagsCount} jumbo bag(s) produced • View Packing`}
          tone="teal"
          href="/packing"
          icon={<PackageCheck className="h-4 w-4" />}
        />
        <KpiCard
          label={dashboardTab === "overview" ? "Total Dispatched Volume" : "Dispatched Volume (Period)"}
          value={`${(dashboardTab === "overview" ? data.overallTotals?.dispatchedQty : data.dispatchedQty) ?? 0 >= 0 ? ((dashboardTab === "overview" ? data.overallTotals?.dispatchedQty : data.dispatchedQty) ?? 0).toFixed(3) : "0.000"} MT`}
          sublabel={`${dashboardTab === "overview" ? data.overallTotals?.dispatchedBagsCount ?? 0 : data.dispatchedBagsCount} approved bag(s) shipped • View Dispatch`}
          tone="emerald"
          href="/dispatch"
          icon={<Truck className="h-4 w-4" />}
        />
        <KpiCard
          label="Closing Available Stock"
          value={`${data.availableQty.toFixed(3)} MT`}
          sublabel={`On-hand yard inventory as on ${fmtDateGB(data.to)} • Open Stock`}
          tone="zinc"
          href="/stock"
          icon={<Boxes className="h-4 w-4" />}
        />
        <KpiCard
          label="Available Bag Units"
          value={data.availableBagsCount}
          sublabel={
            sc.expired > 0
              ? `${sc.expired} expired — click to inspect`
              : "All units tracked in FIFO sequence • View Stock"
          }
          tone={sc.expired > 0 ? "rose" : "amber"}
          icon={<Activity className="h-4 w-4" />}
          href={sc.expired > 0 ? undefined : "/stock"}
          onClick={sc.expired > 0 ? () => setExpiredModalOpen(true) : undefined}
        />
      </div>

      {/* Shelf-Life Distribution Analytics Bar */}
      <SurfaceCard
        title="Shelf-Life Distribution"
        subtitle="Real-time FIFO risk profile across all unallocated inventory"
        action={
          sc.expired > 0 ? (
            <button
              type="button"
              onClick={() => setExpiredModalOpen(true)}
              className={ui.btnDanger}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Inspect {sc.expired} Expired Bag(s)
            </button>
          ) : (
            <StatusBadge tone="emerald">
              <CheckCircle2 className="mr-1 h-3 w-3" />
              No Expired Stock
            </StatusBadge>
          )
        }
      >
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-zinc-100">
          <div
            style={{ width: pct(sc.safe) }}
            className="bg-emerald-500 transition-all"
            title={`Safe: ${sc.safe}`}
          />
          <div
            style={{ width: pct(sc.first + sc.second) }}
            className="bg-amber-400 transition-all"
            title={`1st / 2nd Warning: ${sc.first + sc.second}`}
          />
          <div
            style={{ width: pct(sc.dead) }}
            className="bg-orange-500 transition-all"
            title={`Dead Warning (<=5d): ${sc.dead}`}
          />
          <div
            style={{ width: pct(sc.expired) }}
            className="bg-rose-600 transition-all"
            title={`Expired: ${sc.expired}`}
          />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Link
            href="/stock?bucket=SAFE"
            className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 text-left transition hover:border-emerald-300 hover:bg-emerald-50/40"
          >
            <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Safe (&gt;15 days)
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="font-mono text-xl font-bold text-zinc-950">
                {sc.safe}
              </span>
              <span className="text-[11px] font-medium text-emerald-700">
                View &rarr;
              </span>
            </div>
          </Link>
          <Link
            href="/stock?bucket=WARNING"
            className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 text-left transition hover:border-amber-300 hover:bg-amber-50/40"
          >
            <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              1st / 2nd Warning
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="font-mono text-xl font-bold text-zinc-950">
                {sc.first + sc.second}
              </span>
              <span className="text-[11px] font-medium text-amber-700">
                View &rarr;
              </span>
            </div>
          </Link>
          <Link
            href={`/stock?bucket=${encodeURIComponent("DEAD WARNING")}`}
            className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 text-left transition hover:border-orange-300 hover:bg-orange-50/40"
          >
            <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
              <span className="h-2 w-2 rounded-full bg-orange-500" />
              Dead Alert (&le;5d)
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="font-mono text-xl font-bold text-zinc-950">
                {sc.dead}
              </span>
              <span className="text-[11px] font-medium text-orange-700">
                View &rarr;
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setExpiredModalOpen(true)}
            className="rounded-xl border border-rose-200/80 bg-rose-50/60 p-3 text-left transition hover:bg-rose-50"
          >
            <div className="flex items-center gap-1.5 text-xs font-medium text-rose-700">
              <span className="h-2 w-2 rounded-full bg-rose-600" />
              Expired (&le;0d)
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="font-mono text-xl font-bold text-rose-700">
                {sc.expired}
              </span>
              <span className="text-[11px] font-semibold text-rose-600 underline">
                Details
              </span>
            </div>
          </button>
        </div>
      </SurfaceCard>

      {/* Two-Column Breakdown: Quality Mix & Storage Yard Occupancy */}
      <div className="grid gap-6 lg:grid-cols-2">
        <SurfaceCard
          title="Quality Grade Mix"
          subtitle="QC-released stock grouped by CaO purity specification"
        >
          <div className="space-y-4">
            {data.puritySummary.map((p) => {
              const share = (p.totalQty / totalPurityMt) * 100;
              return (
                <div key={p.quality} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-900">
                      {p.quality}
                    </span>
                    <span className="font-mono font-medium text-zinc-600">
                      {p.totalQty.toFixed(3)} MT • {p.totalBags} bags
                    </span>
                  </div>
                  <ProgressBar
                    pct={share}
                    tone={
                      p.quality.toLowerCase().includes("low") ? "amber" : "teal"
                    }
                  />
                  {p.rows.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {p.rows.map((r) => (
                        <span
                          key={r.size}
                          className="rounded-lg bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600"
                        >
                          {r.size}: {r.bags} ({r.qty.toFixed(2)} MT)
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </SurfaceCard>

        <SurfaceCard
          title="Warehouse & Yard Allocation"
          subtitle="Live closing tonnage across active plant storage bays"
        >
          <div className="space-y-4">
            {data.storageSummary.map((s) => {
              const share = (s.totalQty / totalLocationMt) * 100;
              return (
                <div key={s.location} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-900">
                      {s.location}
                    </span>
                    <span className="font-mono font-medium text-zinc-600">
                      {s.totalQty.toFixed(3)} MT • {s.totalBags} bags
                    </span>
                  </div>
                  <ProgressBar pct={share} tone="emerald" />
                  {s.rows.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {s.rows.map((r) => (
                        <span
                          key={r.size}
                          className="rounded-lg bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600"
                        >
                          {r.size}: {r.bags} ({r.qty.toFixed(2)} MT)
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </SurfaceCard>
      </div>

      {/* PO Fulfillment Grid */}
      <SurfaceCard
        title="Customer PO Fulfillment Pipeline"
        subtitle="Live dispatched vs. committed order quantities with balance tracking"
        action={
          <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-50 p-1">
            {(
              [
                ["all", "All POs"],
                ["open", "Active"],
                ["completed", "Fulfilled"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPoFilter(k)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  poFilter === k
                    ? "bg-white text-zinc-950 shadow-2xs"
                    : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        }
      >
        {filteredPOs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-200 py-8 text-center text-xs text-zinc-500">
            No purchase orders match the current filter.
          </div>
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {filteredPOs.map((po) => {
                const pctDone = po.qty > 0 ? (po.approved / po.qty) * 100 : 0;
                const tone =
                  po.status === "Completed"
                    ? "emerald"
                    : po.status === "Partially Supplied"
                      ? "amber"
                      : po.status === "Cancelled"
                        ? "rose"
                        : "sky";
                return (
                  <div
                    key={po.id}
                    className="space-y-2.5 rounded-2xl border border-zinc-200/85 bg-zinc-50/50 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs font-bold text-zinc-950">
                          <span>{po.poNumber}</span>
                          {po.revCount > 0 && (
                            <span className="rounded bg-zinc-200/70 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700">
                              Rev {po.revCount}
                            </span>
                          )}
                        </div>
                        <div className="truncate text-xs font-medium text-zinc-700">
                          {po.customerName}
                        </div>
                      </div>
                      <StatusBadge tone={tone}>{po.status}</StatusBadge>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                      <span>
                        {po.size} • {po.quality}
                      </span>
                      <span>Due: {fmtDateGB(po.dueDate)}</span>
                    </div>

                    <div>
                      <div className="mb-1 flex justify-between font-mono text-[11px]">
                        <span className="font-semibold text-zinc-900">
                          {po.approved.toFixed(2)} / {po.qty.toFixed(2)} MT
                        </span>
                        <span className="text-zinc-500">
                          {Math.round(pctDone)}%
                        </span>
                      </div>
                      <ProgressBar
                        pct={pctDone}
                        tone={po.status === "Completed" ? "emerald" : "teal"}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/70 pt-2 text-xs">
                      <div>
                        <span className="font-mono font-semibold text-zinc-900">
                          Bal: {po.balance.toFixed(3)} MT
                        </span>
                        {po.pending > 0 && (
                          <span className="ml-2 font-mono text-[11px] text-amber-700">
                            Pending: {po.pending.toFixed(3)}
                          </span>
                        )}
                      </div>
                      {po.status !== "Completed" &&
                        po.status !== "Cancelled" && (
                          <Link
                            href={`/dispatch?poId=${encodeURIComponent(po.id)}`}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 transition hover:bg-teal-100"
                          >
                            Load Truck
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className={`hidden md:block ${ui.tableWrap}`}>
              <table className="w-full min-w-[960px] text-left">
              <thead className={ui.thead}>
                <tr>
                  <th className={ui.th}>PO Number &amp; Customer</th>
                  <th className={ui.th}>Dates (PO / Appr.)</th>
                  <th className={ui.th}>Spec</th>
                  <th className={ui.th}>Fulfillment Progress</th>
                  <th className={ui.th}>Pending / Balance</th>
                  <th className={ui.th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredPOs.map((po) => {
                  const pctDone = po.qty > 0 ? (po.approved / po.qty) * 100 : 0;
                  const tone =
                    po.status === "Completed"
                      ? "emerald"
                      : po.status === "Partially Supplied"
                        ? "amber"
                        : po.status === "Cancelled"
                          ? "rose"
                          : "sky";
                  return (
                    <tr key={po.id} className={ui.tr}>
                      <td className={ui.td}>
                        <div className="font-mono text-xs font-bold text-zinc-950">
                          {po.poNumber}
                          {po.revCount > 0 && (
                            <span className="ml-1.5 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600">
                              Rev {po.revCount}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-500">
                          {po.customerName}
                        </div>
                      </td>
                      <td className={ui.td}>
                        <div className="text-xs text-zinc-800">
                          PO: {fmtDateGB(po.poDate)}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Due: {fmtDateGB(po.dueDate)}
                        </div>
                      </td>
                      <td className={ui.td}>
                        <div className="text-xs font-medium text-zinc-900">
                          {po.size}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          {po.quality}
                        </div>
                      </td>
                      <td className={`${ui.td} min-w-[210px]`}>
                        <div className="mb-1 flex justify-between font-mono text-[11px]">
                          <span className="font-semibold text-zinc-900">
                            {po.approved.toFixed(2)} / {po.qty.toFixed(2)} MT
                          </span>
                          <span className="text-zinc-500">
                            {Math.round(pctDone)}%
                          </span>
                        </div>
                        <ProgressBar
                          pct={pctDone}
                          tone={po.status === "Completed" ? "emerald" : "teal"}
                        />
                      </td>
                      <td className={ui.td}>
                        <div className="font-mono text-xs font-semibold text-zinc-900">
                          Bal: {po.balance.toFixed(3)} MT
                        </div>
                        <div className="font-mono text-[11px] text-amber-700">
                          Pending gate: {po.pending.toFixed(3)} MT
                        </div>
                      </td>
                      <td className={ui.td}>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge tone={tone}>{po.status}</StatusBadge>
                          {po.status !== "Completed" &&
                            po.status !== "Cancelled" && (
                              <Link
                                href={`/dispatch?poId=${encodeURIComponent(po.id)}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] font-semibold text-teal-800 transition hover:bg-teal-100"
                              >
                                Load Truck
                                <ArrowRight className="h-3 w-3" />
                              </Link>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </>
        )}
      </SurfaceCard>
        </>
      )}

      {/* Expired Stock Modal */}
      {expiredModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-2.5 backdrop-blur-[1px] sm:p-4">
          <div className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3.5 sm:px-6 sm:py-4">
              <div>
                <h2 className="text-sm font-bold text-zinc-950 sm:text-base">
                  Expired Stock Audit — As on {fmtDateGB(data.to)}
                </h2>
                <p className="text-xs text-zinc-500">
                  Bags exceeding configured {fmtDateGB(data.to)} shelf-life
                  window
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={exportExpiredCsv}
                  className={ui.btnSecondary}
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className={ui.btnSecondary}
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => setExpiredModalOpen(false)}
                  className={ui.btnPrimary}
                >
                  <X className="h-3.5 w-3.5" />
                  Close
                </button>
              </div>
            </div>

            <div className="overflow-auto p-4 sm:p-6">
              {data.expiredBags.length === 0 ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
                  No expired stock is on hand as on the selected date.
                </div>
              ) : (
                <>
                  <div className="space-y-2.5 md:hidden">
                    {data.expiredBags.map((b) => (
                      <div
                        key={b.id}
                        className="space-y-2 rounded-2xl border border-rose-200/80 bg-rose-50/40 p-3.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-sm font-bold text-zinc-950">
                            {b.barcodeNo}
                          </span>
                          <StatusBadge tone="rose">
                            +{b.daysExpired}d over
                          </StatusBadge>
                        </div>
                        <div className="text-zinc-600">
                          {b.kiln} • {b.size} • {b.qty.toFixed(3)} MT •{" "}
                          {b.location}
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="font-mono text-[11px] text-zinc-500">
                            Lot: {b.lot}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setLabelBag({
                                barcodeNo: b.barcodeNo,
                                qrToken: b.qrToken,
                                manufacturingDate: b.packedDate,
                                packedDate: b.packedDate,
                                size: b.size,
                                qty: b.qty,
                                quality: b.quality,
                                qualityApproved:
                                  b.quality === "High Purity" ||
                                  b.quality === "Low Purity",
                              })
                            }
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700"
                          >
                            <QrCode className="h-3 w-3" />
                            Label
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className={`hidden md:block ${ui.tableWrap}`}>
                    <table className="w-full min-w-[1050px] text-left">
                    <thead className={ui.thead}>
                      <tr>
                        <th className={ui.th}>Barcode</th>
                        <th className={ui.th}>Sticker</th>
                        <th className={ui.th}>Lot No.</th>
                        <th className={ui.th}>Packed</th>
                        <th className={ui.th}>Kiln / Size</th>
                        <th className={ui.th}>Qty MT</th>
                        <th className={ui.th}>Quality</th>
                        <th className={ui.th}>Location</th>
                        <th className={ui.th}>Shelf End</th>
                        <th className={ui.th}>Days Over</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.expiredBags.map((b) => (
                        <tr key={b.id} className={ui.tr}>
                          <td className={`${ui.td} font-mono font-bold`}>
                            {b.barcodeNo}
                          </td>
                          <td className={ui.td}>
                            <button
                              type="button"
                              onClick={() =>
                                setLabelBag({
                                  barcodeNo: b.barcodeNo,
                                  qrToken: b.qrToken,
                                  manufacturingDate: b.packedDate,
                                  packedDate: b.packedDate,
                                  size: b.size,
                                  qty: b.qty,
                                  quality: b.quality,
                                  qualityApproved:
                                    b.quality === "High Purity" ||
                                    b.quality === "Low Purity",
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                            >
                              <QrCode className="h-3 w-3" />
                              Label
                            </button>
                          </td>
                          <td className={`${ui.td} font-mono text-xs`}>
                            {b.lot}
                          </td>
                          <td className={ui.td}>{fmtDateGB(b.packedDate)}</td>
                          <td className={ui.td}>
                            {b.kiln} • {b.size}
                          </td>
                          <td className={`${ui.td} font-mono`}>
                            {b.qty.toFixed(3)}
                          </td>
                          <td className={ui.td}>{b.quality}</td>
                          <td className={ui.td}>{b.location}</td>
                          <td className={ui.td}>{fmtDateGB(b.shelfEnd)}</td>
                          <td className={ui.td}>
                            <StatusBadge tone="rose">
                              +{b.daysExpired}d
                            </StatusBadge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <BagLabelModal bag={labelBag} onClose={() => setLabelBag(null)} />
    </div>
  );
}
