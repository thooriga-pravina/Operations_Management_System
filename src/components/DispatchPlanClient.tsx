"use client";

import { useState } from "react";
import { CalendarClock, CheckCircle2, Plus, Trash2, TrendingUp } from "lucide-react";
import { DISPATCH_MISS_REASONS, fmtDateGB } from "@/lib/quicklime";
import type { MasterSnapshot } from "@/lib/quicklime-server";
import {
  AlertBanner,
  KpiCard,
  PageHeader,
  ProgressBar,
  SlideDrawer,
  StatusBadge,
  SurfaceCard,
  ui,
} from "@/components/ui";

interface PlanRow {
  id: string;
  date: string;
  poId: string;
  poNumber: string;
  customer: string;
  size: string;
  quality: string;
  qty: number;
  destination: string;
  remarks: string;
  missReason: string;
  missReasonRemarks: string;
  actual: number;
  balance: number;
  achievement: number;
  status: string;
}

interface OpenPOOption {
  id: string;
  poNumber: string;
  customerName: string;
  size: string;
  quality: string;
  destination: string;
}

export function DispatchPlanClient({
  master,
  initialRows,
  openPOs,
  today,
  readOnly = false,
}: {
  master: MasterSnapshot;
  initialRows: PlanRow[];
  openPOs: OpenPOOption[];
  today: string;
  readOnly?: boolean;
}) {
  const [rows, setRows] = useState<PlanRow[]>(initialRows);
  const [mode, setMode] = useState<"day" | "month">("day");
  const [filterDay, setFilterDay] = useState(today);
  const [filterMonth, setFilterMonth] = useState(today.slice(0, 7));
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [dpDate, setDpDate] = useState(today);
  const [dpPoId, setDpPoId] = useState("");
  const [dpCustomer, setDpCustomer] = useState("");
  const [dpSize, setDpSize] = useState(master.sizes[0] ?? "");
  const [dpQuality, setDpQuality] = useState(master.qualities[0] ?? "");
  const [dpQty, setDpQty] = useState("");
  const [dpDest, setDpDest] = useState("");
  const [dpRemarks, setDpRemarks] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function reload(
    nextMode: "day" | "month",
    nextDay: string,
    nextMonth: string
  ) {
    const res = await fetch(
      `/api/dispatch-plan?mode=${nextMode}&day=${encodeURIComponent(nextDay)}&month=${encodeURIComponent(nextMonth)}`
    );
    if (!res.ok) return;
    const data = (await res.json()) as { rows: PlanRow[] };
    setRows(data.rows);
  }

  async function handleSavePlan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/dispatch-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: dpDate,
        poId: dpPoId,
        customer: dpCustomer,
        size: dpSize,
        quality: dpQuality,
        qty: dpQty,
        destination: dpDest,
        remarks: dpRemarks,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "Failed to save dispatch plan.");
      return;
    }
    setDpQty("");
    setDpRemarks("");
    setDrawerOpen(false);
    await reload(mode, filterDay, filterMonth);
  }

  async function updateMissReason(
    id: string,
    missReason?: string,
    missReasonRemarks?: string
  ) {
    await fetch("/api/dispatch-plan", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, missReason, missReasonRemarks }),
    });
    await reload(mode, filterDay, filterMonth);
  }

  async function deletePlan(id: string) {
    if (!window.confirm("Delete this dispatch plan entry?")) return;
    await fetch(`/api/dispatch-plan?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await reload(mode, filterDay, filterMonth);
  }

  const totalPlan = rows.reduce((s, r) => s + r.qty, 0);
  const totalActual = rows.reduce((s, r) => s + r.actual, 0);
  const totalBalance = Math.max(0, totalPlan - totalActual);
  const achievement = totalPlan > 0 ? (totalActual / totalPlan) * 100 : 0;
  const missedCount = rows.filter((r) =>
    ["NOT DISPATCHED", "SHORT DISPATCHED"].includes(r.status)
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Commercial"
        title="Dispatch Schedule & Target Attainment"
        description="Plan daily truck targets per Customer PO and benchmark actual gate-approved tonnage with variance root-cause tracking."
        actions={
          <>
            <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-1">
              {(["day", "month"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    void reload(m, filterDay, filterMonth);
                  }}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    mode === m
                      ? "bg-zinc-900 text-white"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  {m === "day" ? "Day" : "Month"}
                </button>
              ))}
            </div>
            {mode === "day" ? (
              <input
                type="date"
                value={filterDay}
                onChange={(e) => {
                  setFilterDay(e.target.value);
                  void reload("day", e.target.value, filterMonth);
                }}
                className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800"
              />
            ) : (
              <input
                type="month"
                value={filterMonth}
                onChange={(e) => {
                  setFilterMonth(e.target.value);
                  void reload("month", filterDay, e.target.value);
                }}
                className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800"
              />
            )}
            {readOnly ? (
              <StatusBadge tone="amber">Read-Only View</StatusBadge>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setDrawerOpen(true);
                }}
                className={ui.btnTeal}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Dispatch Plan
              </button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-5">
        <KpiCard
          label="Planned Volume"
          value={`${totalPlan.toFixed(3)} MT`}
          tone="zinc"
          icon={<CalendarClock className="h-4 w-4" />}
        />
        <KpiCard
          label="Actual Approved"
          value={`${totalActual.toFixed(3)} MT`}
          tone="emerald"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KpiCard
          label="Shortfall / Balance"
          value={`${totalBalance.toFixed(3)} MT`}
          tone="amber"
          icon={<CalendarClock className="h-4 w-4" />}
        />
        <KpiCard
          label="Attainment Rate"
          value={`${achievement.toFixed(1)}%`}
          tone="teal"
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <KpiCard
          label="Missed / Short Targets"
          value={missedCount}
          tone={missedCount > 0 ? "rose" : "emerald"}
        />
      </div>

      <SurfaceCard
        title="Schedule vs. Execution Grid"
        subtitle="Past-due shortfalls prompt operational miss reasons for review"
      >
        <div className="space-y-2.5 md:hidden">
          {rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 py-8 text-center text-xs text-zinc-400">
              No dispatch plans found for this timeframe.
            </div>
          ) : (
            rows.map((r) => {
              const needsReason = r.date < today && r.actual + 1e-9 < r.qty;
              const tone =
                r.status === "ACHIEVED"
                  ? "emerald"
                  : r.status === "NOT DISPATCHED" ||
                      r.status === "SHORT DISPATCHED"
                    ? "rose"
                    : "sky";
              return (
                <div
                  key={r.id}
                  className="space-y-2 rounded-2xl border border-zinc-200/85 bg-zinc-50/50 p-3.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-zinc-950">
                        {r.customer}
                      </div>
                      <div className="font-mono text-[11px] text-zinc-500">
                        {r.poNumber} • {fmtDateGB(r.date)}
                      </div>
                    </div>
                    <StatusBadge tone={tone}>{r.status}</StatusBadge>
                  </div>
                  <div className="text-zinc-600">
                    {r.size} • {r.quality}
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between font-mono text-[11px]">
                      <span>
                        {r.actual.toFixed(2)} / {r.qty.toFixed(2)} MT
                      </span>
                      <span className="font-semibold">
                        {r.achievement.toFixed(1)}%
                      </span>
                    </div>
                    <ProgressBar
                      pct={r.achievement}
                      tone={r.achievement >= 100 ? "emerald" : "teal"}
                    />
                  </div>
                  {needsReason && (
                    <div className="space-y-1.5 pt-1">
                      <select
                        value={r.missReason}
                        onChange={(e) =>
                          void updateMissReason(r.id, e.target.value)
                        }
                        className={ui.select}
                      >
                        <option value="">Select miss reason...</option>
                        {DISPATCH_MISS_REASONS.map((reason) => (
                          <option key={reason} value={reason}>
                            {reason}
                          </option>
                        ))}
                      </select>
                      {r.missReason === "Other" && (
                        <input
                          type="text"
                          defaultValue={r.missReasonRemarks}
                          placeholder="Enter details"
                          onBlur={(e) =>
                            void updateMissReason(
                              r.id,
                              undefined,
                              e.target.value
                            )
                          }
                          className={ui.input}
                        />
                      )}
                    </div>
                  )}
                  <div className="flex justify-end border-t border-zinc-200/70 pt-2">
                    <button
                      type="button"
                      onClick={() => deletePlan(r.id)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className={`hidden md:block ${ui.tableWrap}`}>
          <table className="w-full min-w-[1050px] text-left">
            <thead className={ui.thead}>
              <tr>
                <th className={ui.th}>Plan Date</th>
                <th className={ui.th}>Customer &amp; PO</th>
                <th className={ui.th}>Spec</th>
                <th className={ui.th}>Attainment</th>
                <th className={ui.th}>Status</th>
                <th className={ui.th}>Miss Reason</th>
                <th className={ui.th}>Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-xs text-zinc-400"
                  >
                    No dispatch plans found for this timeframe.
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const needsReason =
                    r.date < today && r.actual + 1e-9 < r.qty;
                  const tone =
                    r.status === "ACHIEVED"
                      ? "emerald"
                      : r.status === "NOT DISPATCHED" ||
                          r.status === "SHORT DISPATCHED"
                        ? "rose"
                        : "sky";
                  return (
                    <tr key={r.id} className={ui.tr}>
                      <td className={ui.td}>{fmtDateGB(r.date)}</td>
                      <td className={ui.td}>
                        <div className="font-semibold text-zinc-950">
                          {r.customer}
                        </div>
                        <div className="font-mono text-xs text-zinc-500">
                          {r.poNumber}
                        </div>
                      </td>
                      <td className={ui.td}>
                        <div className="text-xs">{r.size}</div>
                        <div className="text-[11px] text-zinc-500">
                          {r.quality}
                        </div>
                      </td>
                      <td className={`${ui.td} min-w-[190px]`}>
                        <div className="mb-1 flex justify-between font-mono text-[11px]">
                          <span>
                            {r.actual.toFixed(2)} / {r.qty.toFixed(2)} MT
                          </span>
                          <span className="font-semibold">
                            {r.achievement.toFixed(1)}%
                          </span>
                        </div>
                        <ProgressBar
                          pct={r.achievement}
                          tone={r.achievement >= 100 ? "emerald" : "teal"}
                        />
                      </td>
                      <td className={ui.td}>
                        <StatusBadge tone={tone}>{r.status}</StatusBadge>
                      </td>
                      <td className={ui.td}>
                        {needsReason ? (
                          <div className="space-y-1">
                            <select
                              value={r.missReason}
                              onChange={(e) =>
                                void updateMissReason(r.id, e.target.value)
                              }
                              className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs"
                            >
                              <option value="">Select reason</option>
                              {DISPATCH_MISS_REASONS.map((reason) => (
                                <option key={reason} value={reason}>
                                  {reason}
                                </option>
                              ))}
                            </select>
                            {r.missReason === "Other" && (
                              <input
                                type="text"
                                defaultValue={r.missReasonRemarks}
                                placeholder="Enter details"
                                onBlur={(e) =>
                                  void updateMissReason(
                                    r.id,
                                    undefined,
                                    e.target.value
                                  )
                                }
                                className="block w-full rounded-lg border border-zinc-200 px-2 py-1 text-xs"
                              />
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-zinc-400">—</span>
                        )}
                      </td>
                      <td className={ui.td}>
                        <button
                          type="button"
                          onClick={() => deletePlan(r.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </SurfaceCard>

      <SlideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Schedule Dispatch Target"
      >
        <form onSubmit={handleSavePlan} className="space-y-4">
          <AlertBanner type="error" message={error} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={ui.label}>Plan Dispatch Date</label>
              <input
                type="date"
                required
                value={dpDate}
                onChange={(e) => setDpDate(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Customer PO</label>
              <select
                value={dpPoId}
                onChange={(e) => {
                  setDpPoId(e.target.value);
                  const po = openPOs.find((p) => p.id === e.target.value);
                  if (po) {
                    setDpCustomer(po.customerName);
                    setDpSize(po.size);
                    setDpQuality(po.quality);
                    setDpDest(po.destination);
                  }
                }}
                className={ui.select}
              >
                <option value="">Select PO</option>
                {openPOs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.customerName} • {p.poNumber} • {p.size}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Customer</label>
              <input
                type="text"
                value={dpCustomer}
                onChange={(e) => setDpCustomer(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Size</label>
              <select
                value={dpSize}
                onChange={(e) => setDpSize(e.target.value)}
                className={ui.select}
              >
                {master.sizes.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Quality</label>
              <select
                value={dpQuality}
                onChange={(e) => setDpQuality(e.target.value)}
                className={ui.select}
              >
                {master.qualities.map((q) => (
                  <option key={q}>{q}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Planned Quantity (MT) *</label>
              <input
                type="number"
                step="0.001"
                min="0.001"
                required
                value={dpQty}
                onChange={(e) => setDpQty(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Destination</label>
              <input
                type="text"
                value={dpDest}
                onChange={(e) => setDpDest(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Remarks</label>
              <input
                type="text"
                value={dpRemarks}
                onChange={(e) => setDpRemarks(e.target.value)}
                className={ui.input}
              />
            </div>
          </div>
          <button type="submit" className={ui.btnTeal}>
            Save Plan Target
          </button>
        </form>
      </SlideDrawer>
    </div>
  );
}
