"use client";

import { useState } from "react";
import { Boxes, CheckSquare, PackageCheck } from "lucide-react";
import { fmtDateGB } from "@/lib/quicklime";
import {
  KpiCard,
  PageHeader,
  ProgressBar,
  StatusBadge,
  SurfaceCard,
  ui,
} from "@/components/ui";

interface LotRow {
  lot: string;
  packedDate: string;
  packedBags: number;
  packedQty: number;
  dispatchedBags: number;
  dispatchedQty: number;
  availableBags: number;
  availableQty: number;
  status: string;
}

export function LotsClient({
  initialRows,
  initialDate,
  initialMonth,
}: {
  initialRows: LotRow[];
  initialDate: string;
  initialMonth: string;
}) {
  const [rows, setRows] = useState<LotRow[]>(initialRows);
  const [mode, setMode] = useState<"date" | "month">("month");
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [selectedMonth, setSelectedMonth] = useState(initialMonth);

  async function reload(
    nextMode: "date" | "month",
    nextDate: string,
    nextMonth: string
  ) {
    const res = await fetch(
      `/api/lots?mode=${nextMode}&date=${encodeURIComponent(nextDate)}&month=${encodeURIComponent(nextMonth)}`
    );
    if (!res.ok) return;
    const data = (await res.json()) as { rows: LotRow[] };
    setRows(data.rows);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Logistics & Yard"
        title={`Lot Consumption Summary — ${mode === "date" ? fmtDateGB(selectedDate) : selectedMonth}`}
        description="Track production lots from packed output through approved shipments and remaining yard availability."
        actions={
          <>
            <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-1">
              {(["date", "month"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    void reload(m, selectedDate, selectedMonth);
                  }}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold ${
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
                  setSelectedDate(e.target.value);
                  void reload("date", e.target.value, selectedMonth);
                }}
                className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800"
              />
            ) : (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => {
                  setSelectedMonth(e.target.value);
                  void reload("month", selectedDate, e.target.value);
                }}
                className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800"
              />
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <KpiCard
          label="Active Lots"
          value={rows.length}
          tone="zinc"
          icon={<CheckSquare className="h-4 w-4" />}
        />
        <KpiCard
          label="Packed Bags"
          value={rows.reduce((s, r) => s + r.packedBags, 0)}
          tone="teal"
          icon={<PackageCheck className="h-4 w-4" />}
        />
        <KpiCard
          label="Packed Tonnage"
          value={`${rows.reduce((s, r) => s + r.packedQty, 0).toFixed(3)} MT`}
          tone="zinc"
          icon={<Boxes className="h-4 w-4" />}
        />
        <KpiCard
          label="Available Tonnage"
          value={`${rows.reduce((s, r) => s + r.availableQty, 0).toFixed(3)} MT`}
          tone="emerald"
          icon={<Boxes className="h-4 w-4" />}
        />
      </div>

      <SurfaceCard title="Lot Genealogy & Depletion">
        <div className="space-y-2.5 md:hidden">
          {rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 py-8 text-center text-xs text-zinc-400">
              No production lots found in this timeframe.
            </div>
          ) : (
            rows.map((r) => {
              const pct =
                r.packedQty > 0 ? (r.dispatchedQty / r.packedQty) * 100 : 0;
              const tone =
                r.status.toLowerCase().includes("complete") ||
                r.status.toLowerCase().includes("full")
                  ? "emerald"
                  : r.availableBags === r.packedBags
                    ? "sky"
                    : "amber";
              return (
                <div
                  key={r.lot}
                  className="space-y-2 rounded-2xl border border-zinc-200/85 bg-zinc-50/50 p-3.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-bold text-zinc-950">
                        {r.lot}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {fmtDateGB(r.packedDate)} • {r.packedBags} bags (
                        {r.packedQty.toFixed(3)} MT)
                      </div>
                    </div>
                    <StatusBadge tone={tone}>{r.status}</StatusBadge>
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between font-mono text-[11px]">
                      <span>
                        Dispatched: {r.dispatchedBags} ({r.dispatchedQty.toFixed(2)}{" "}
                        MT)
                      </span>
                      <span className="text-zinc-500">{Math.round(pct)}%</span>
                    </div>
                    <ProgressBar pct={pct} tone="teal" />
                  </div>
                  <div className="font-mono text-[11px] font-semibold text-teal-800">
                    On-Hand: {r.availableBags} bags • {r.availableQty.toFixed(3)}{" "}
                    MT
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className={`hidden md:block ${ui.tableWrap}`}>
          <table className="w-full min-w-[900px] text-left">
            <thead className={ui.thead}>
              <tr>
                <th className={ui.th}>Packed Date</th>
                <th className={ui.th}>Lot Reference</th>
                <th className={ui.th}>Packed</th>
                <th className={ui.th}>Dispatched Progress</th>
                <th className={ui.th}>On-Hand Balance</th>
                <th className={ui.th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-xs text-zinc-400"
                  >
                    No production lots found in this timeframe.
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const pct =
                    r.packedQty > 0
                      ? (r.dispatchedQty / r.packedQty) * 100
                      : 0;
                  const tone =
                    r.status.toLowerCase().includes("complete") ||
                    r.status.toLowerCase().includes("full")
                      ? "emerald"
                      : r.availableBags === r.packedBags
                        ? "sky"
                        : "amber";
                  return (
                    <tr key={r.lot} className={ui.tr}>
                      <td className={ui.td}>{fmtDateGB(r.packedDate)}</td>
                      <td className={`${ui.td} font-mono font-bold text-zinc-950`}>
                        {r.lot}
                      </td>
                      <td className={`${ui.td} font-mono text-xs`}>
                        {r.packedBags} bags • {r.packedQty.toFixed(3)} MT
                      </td>
                      <td className={`${ui.td} min-w-[190px]`}>
                        <div className="mb-1 flex justify-between font-mono text-[11px]">
                          <span>
                            {r.dispatchedBags} bags ({r.dispatchedQty.toFixed(2)}{" "}
                            MT)
                          </span>
                          <span className="text-zinc-500">
                            {Math.round(pct)}%
                          </span>
                        </div>
                        <ProgressBar pct={pct} tone="teal" />
                      </td>
                      <td className={`${ui.td} font-mono font-semibold text-teal-800`}>
                        {r.availableBags} bags • {r.availableQty.toFixed(3)} MT
                      </td>
                      <td className={ui.td}>
                        <StatusBadge tone={tone}>{r.status}</StatusBadge>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </SurfaceCard>
    </div>
  );
}
