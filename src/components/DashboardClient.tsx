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
  FlaskConical,
  PackageCheck,
  Printer,
  QrCode,
  ScanLine,
  Truck,
  X,
} from "lucide-react";
import { fmtDateGB } from "@/lib/quicklime";
import { BagLabelModal, type LabelBagInfo } from "@/components/BagLabelModal";
import {
  KpiCard,
  PageHeader,
  ProgressBar,
  StatusBadge,
  SurfaceCard,
  ui,
} from "@/components/ui";

export interface DashboardSnapshot {
  mode: "date" | "month";
  from: string;
  to: string;
  packedQty: number;
  packedBagsCount: number;
  dispatchedQty: number;
  dispatchedBagsCount: number;
  availableQty: number;
  availableBagsCount: number;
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
    <div className="space-y-6">
      <PageHeader
        eyebrow="Command Center"
        title={periodLabel}
        description={`Period throughput & FIFO closing stock as on ${fmtDateGB(data.to)}. Opening-stock migration is counted in closing inventory and aging checks.`}
        actions={
          <>
            <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-1">
              {(["date", "month"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    void refresh(m, selectedDate, selectedMonth);
                  }}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    mode === m
                      ? "bg-zinc-900 text-white"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  {m === "date" ? "Daily" : "Monthly"}
                </button>
              ))}
            </div>

            {mode === "date" ? (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  const v = e.target.value;
                  setSelectedDate(v);
                  void refresh("date", v, selectedMonth);
                }}
                className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 outline-none focus:border-teal-600"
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
                className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 outline-none focus:border-teal-600"
              />
            )}

            <Link href="/packing" className={ui.btnSecondary}>
              <PackageCheck className="h-3.5 w-3.5" />
              Pack Batch
            </Link>
            <Link href="/scanner" className={ui.btnTeal}>
              <ScanLine className="h-3.5 w-3.5" />
              Scan Code
            </Link>
          </>
        }
      />

      {loading && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-3 py-2 text-xs font-medium text-teal-800">
          Refreshing snapshot for selected period...
        </div>
      )}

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

      {/* Top KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Packed Volume (Period)"
          value={`${data.packedQty.toFixed(3)} MT`}
          sublabel={`${data.packedBagsCount} jumbo bag(s) produced`}
          tone="teal"
          icon={<PackageCheck className="h-4 w-4" />}
        />
        <KpiCard
          label="Dispatched Volume (Period)"
          value={`${data.dispatchedQty.toFixed(3)} MT`}
          sublabel={`${data.dispatchedBagsCount} approved bag(s) shipped`}
          tone="emerald"
          icon={<Truck className="h-4 w-4" />}
        />
        <KpiCard
          label="Closing Available Stock"
          value={`${data.availableQty.toFixed(3)} MT`}
          sublabel={`On-hand yard inventory as on ${fmtDateGB(data.to)}`}
          tone="zinc"
          icon={<Boxes className="h-4 w-4" />}
        />
        <KpiCard
          label="Available Bag Units"
          value={data.availableBagsCount}
          sublabel={
            sc.expired > 0
              ? `${sc.expired} expired — click to inspect`
              : "All units tracked in FIFO sequence"
          }
          tone={sc.expired > 0 ? "rose" : "amber"}
          icon={<Activity className="h-4 w-4" />}
          onClick={sc.expired > 0 ? () => setExpiredModalOpen(true) : undefined}
        />
      </div>

      {/* 45-Day Shelf Life Analytics Bar */}
      <SurfaceCard
        title="45-Day Shelf-Life Distribution"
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
          <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Safe (&gt;15 days)
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-zinc-950">
              {sc.safe}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              1st / 2nd Warning
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-zinc-950">
              {sc.first + sc.second}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-500">
              <span className="h-2 w-2 rounded-full bg-orange-500" />
              Dead Alert (&le;5d)
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-zinc-950">
              {sc.dead}
            </div>
          </div>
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
          <div className={ui.tableWrap}>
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
                        <StatusBadge tone={tone}>{po.status}</StatusBadge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>

      {/* Expired Stock Modal */}
      {expiredModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[1px]">
          <div className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-zinc-950">
                  Expired Stock Audit — As on {fmtDateGB(data.to)}
                </h2>
                <p className="text-xs text-zinc-500">
                  Bags exceeding configured {fmtDateGB(data.to)} shelf-life
                  window
                </p>
              </div>
              <div className="flex items-center gap-2">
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

            <div className="overflow-auto p-6">
              {data.expiredBags.length === 0 ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
                  No expired stock is on hand as on the selected date.
                </div>
              ) : (
                <div className={ui.tableWrap}>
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
              )}
            </div>
          </div>
        </div>
      )}

      <BagLabelModal bag={labelBag} onClose={() => setLabelBag(null)} />
    </div>
  );
}
