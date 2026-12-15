"use client";

import { useState } from "react";
import { Boxes, CheckCircle2, DatabaseBackup, Plus, Trash2 } from "lucide-react";
import {
  distributeOpeningWeights,
  fmtDateGB,
  validBagWeight,
} from "@/lib/quicklime";
import type { MasterSnapshot } from "@/lib/quicklime-server";
import {
  AlertBanner,
  KpiCard,
  PageHeader,
  SlideDrawer,
  StatusBadge,
  SurfaceCard,
  ui,
} from "@/components/ui";

interface OpeningGroup {
  id: string;
  openingGroupNo: string;
  openingStockAsOf: string;
  manufacturingDate: string;
  size: string;
  quality: string;
  qualityApproved: boolean;
  bagsCount: number;
  importedQty: number;
  availableBags: number;
  availableQty: number;
  weightBasis: string;
  originalLegacyLot: string;
  location: string;
}

export function OpeningStockClient({
  master,
  initialClosed,
  initialGroups,
  initialUnused,
  initialStats,
  today,
}: {
  master: MasterSnapshot;
  initialClosed: boolean;
  initialGroups: OpeningGroup[];
  initialUnused: Array<{ barcodeNo: string }>;
  initialStats: {
    totalBags: number;
    totalQty: number;
    availableBags: number;
    availableQty: number;
  };
  today: string;
}) {
  const [closed, setClosed] = useState(initialClosed);
  const [groups, setGroups] = useState<OpeningGroup[]>(initialGroups);
  const [unused, setUnused] = useState(initialUnused);
  const [stats, setStats] = useState(initialStats);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [asOf, setAsOf] = useState(today);
  const [mfgDate, setMfgDate] = useState("");
  const [kiln, setKiln] = useState("");
  const [screen, setScreen] = useState("");
  const [size, setSize] = useState(master.sizes[0] ?? "");
  const [silo, setSilo] = useState("");
  const [location, setLocation] = useState(master.locations[0] ?? "");
  const [existingLot, setExistingLot] = useState("");
  const [bagCount, setBagCount] = useState(5);
  const [weightMethod, setWeightMethod] = useState<"AVERAGE" | "INDIVIDUAL">(
    "AVERAGE"
  );
  const [totalQty, setTotalQty] = useState(5);
  const [qcMode, setQcMode] = useState<"APPROVED" | "PENDING">("APPROVED");
  const [quality, setQuality] = useState(master.qualities[0] ?? "");
  const [purity, setPurity] = useState("");
  const [qcDate, setQcDate] = useState(today);
  const [qcBy, setQcBy] = useState(
    master.qualityTeam.find((q) => q.id === master.defaultQualityControllerId)
      ?.name ?? ""
  );
  const [remarks, setRemarks] = useState("");

  const [draftRows, setDraftRows] = useState<
    Array<{ barcodeNo: string; qty: string }>
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function reload() {
    const res = await fetch("/api/opening-stock");
    if (!res.ok) return;
    const data = (await res.json()) as {
      closed: boolean;
      groups: OpeningGroup[];
      unusedTokens: Array<{ barcodeNo: string }>;
      stats: typeof stats;
    };
    setClosed(data.closed);
    setGroups(data.groups);
    setUnused(data.unusedTokens);
    setStats(data.stats);
  }

  function generateRows() {
    setError(null);
    setNotice(null);
    if (!asOf || !mfgDate || !size || !location) {
      setError(
        "Enter Opening Stock As On Date, Original Manufacturing Date, Size, and Location."
      );
      return;
    }
    if (mfgDate > asOf) {
      setError(
        "Original Manufacturing Date cannot be later than Opening Stock As On Date."
      );
      return;
    }
    if (unused.length < bagCount) {
      setError(
        `Only ${unused.length} unused barcodes are ready. Generate more in Barcode Pool.`
      );
      return;
    }
    let weights = Array<string>(bagCount).fill("");
    if (weightMethod === "AVERAGE") {
      const distributed = distributeOpeningWeights(totalQty, bagCount);
      if (!distributed) {
        setError(
          "Total Opening Quantity must distribute evenly with every bag between 0.600 and 1.400 MT."
        );
        return;
      }
      weights = distributed;
    }
    setDraftRows(
      unused
        .slice(0, bagCount)
        .map((t, idx) => ({ barcodeNo: t.barcodeNo, qty: weights[idx] }))
    );
  }

  async function saveGroup() {
    setError(null);
    setNotice(null);
    if (draftRows.some((r) => !validBagWeight(r.qty))) {
      setError("Every opening-stock bag requires weight from 0.600 to 1.400 MT.");
      return;
    }
    const res = await fetch("/api/opening-stock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        common: {
          openingStockAsOf: asOf,
          manufacturingDate: mfgDate,
          kiln,
          screen,
          size,
          silo,
          location,
          existingLot,
          remarks,
          weightMethod,
          qcMode,
          quality,
          purity,
          qcDate,
          qcBy,
        },
        rows: draftRows,
      }),
    });
    const data = (await res.json()) as {
      groupNo?: string;
      count?: number;
      error?: string;
    };
    if (!res.ok) {
      setError(data.error || "Failed to save opening stock.");
      return;
    }
    setDraftRows([]);
    setDrawerOpen(false);
    setNotice(`Saved opening stock ${data.groupNo} (${data.count} bags).`);
    await reload();
  }

  async function toggleMigrationClosed(nextClosed: boolean) {
    const res = await fetch("/api/master", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ openingMigrationClosed: nextClosed }),
    });
    if (res.ok) await reload();
  }

  async function deleteGroup(id: string) {
    if (!window.confirm("Delete this opening-stock group?")) return;
    const res = await fetch(
      `/api/opening-stock?groupId=${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "Cannot delete group.");
      return;
    }
    await reload();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Production & Lab"
        title="Opening Stock Migration"
        description="Bring pre-system physical bags into FIFO inventory using original manufacturing dates (excluded from period packing KPIs)."
        actions={
          <>
            <button
              type="button"
              onClick={() => toggleMigrationClosed(!closed)}
              className={ui.btnSecondary}
            >
              {closed ? "Reopen Migration" : "Close Migration Phase"}
            </button>
            {!closed && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setDrawerOpen(true);
                }}
                className={ui.btnTeal}
              >
                <Plus className="h-3.5 w-3.5" />
                Import Opening Group
              </button>
            )}
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Imported Bags"
          value={stats.totalBags}
          tone="zinc"
          icon={<DatabaseBackup className="h-4 w-4" />}
        />
        <KpiCard
          label="Imported Quantity"
          value={`${stats.totalQty.toFixed(3)} MT`}
          tone="teal"
          icon={<Boxes className="h-4 w-4" />}
        />
        <KpiCard
          label="Remaining Bags"
          value={stats.availableBags}
          tone="emerald"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KpiCard
          label="Remaining Tonnage"
          value={`${stats.availableQty.toFixed(3)} MT`}
          tone="emerald"
          icon={<Boxes className="h-4 w-4" />}
        />
      </div>

      {closed && (
        <AlertBanner
          type="info"
          message="Opening Stock Migration is marked CLOSED. Existing migrated stock stays active in FIFO & dispatch."
        />
      )}
      <AlertBanner type="error" message={error} />
      <AlertBanner type="success" message={notice} />

      <SurfaceCard
        title="Migrated Stock Groups"
        subtitle="Historical bags anchored to original production dates and custom shelf-life dates"
      >
        <div className="space-y-2.5 md:hidden">
          {groups.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 py-8 text-center text-xs text-zinc-400">
              No opening-stock groups migrated.
            </div>
          ) : (
            groups.map((g) => (
              <div
                key={g.id}
                className="space-y-2 rounded-2xl border border-zinc-200/85 bg-zinc-50/50 p-3.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-zinc-950">
                      {g.openingGroupNo}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      As on: {fmtDateGB(g.openingStockAsOf)} • Mfg:{" "}
                      {fmtDateGB(g.manufacturingDate)}
                    </div>
                  </div>
                  <StatusBadge tone={g.qualityApproved ? "emerald" : "amber"}>
                    {g.qualityApproved ? g.quality : "Pending QC"}
                  </StatusBadge>
                </div>
                <div className="text-zinc-700">
                  {g.size} • {g.location}
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-zinc-200/70 pt-2">
                  <div className="font-mono text-[11px]">
                    Avail:{" "}
                    <strong className="text-teal-800">
                      {g.availableBags}/{g.bagsCount} bags (
                      {g.availableQty.toFixed(3)} MT)
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteGroup(g.id)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className={`hidden md:block ${ui.tableWrap}`}>
          <table className="w-full min-w-[960px] text-left">
            <thead className={ui.thead}>
              <tr>
                <th className={ui.th}>Group No.</th>
                <th className={ui.th}>As On / Mfg Date</th>
                <th className={ui.th}>Spec &amp; QC</th>
                <th className={ui.th}>Imported</th>
                <th className={ui.th}>Available</th>
                <th className={ui.th}>Location</th>
                <th className={ui.th}>Action</th>
              </tr>
            </thead>
            <tbody>
              {groups.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-zinc-400">
                    No opening-stock groups migrated.
                  </td>
                </tr>
              ) : (
                groups.map((g) => (
                  <tr key={g.id} className={ui.tr}>
                    <td className={`${ui.td} font-mono font-bold text-zinc-950`}>
                      {g.openingGroupNo}
                    </td>
                    <td className={ui.td}>
                      <div className="text-xs text-zinc-800">
                        As on: {fmtDateGB(g.openingStockAsOf)}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Mfg: {fmtDateGB(g.manufacturingDate)}
                      </div>
                    </td>
                    <td className={ui.td}>
                      <div className="text-xs font-medium text-zinc-900">
                        {g.size}
                      </div>
                      <StatusBadge
                        tone={g.qualityApproved ? "emerald" : "amber"}
                      >
                        {g.qualityApproved ? g.quality : "Pending QC"}
                      </StatusBadge>
                    </td>
                    <td className={`${ui.td} font-mono text-xs`}>
                      {g.bagsCount} bags ({g.importedQty.toFixed(3)} MT)
                    </td>
                    <td className={`${ui.td} font-mono text-xs font-semibold text-teal-800`}>
                      {g.availableBags} bags ({g.availableQty.toFixed(3)} MT)
                    </td>
                    <td className={ui.td}>{g.location}</td>
                    <td className={ui.td}>
                      <button
                        type="button"
                        onClick={() => deleteGroup(g.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </SurfaceCard>

      <SlideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Import Opening Stock Group"
        subtitle="Distribute aggregate weight or enter individual bag weights across serial unused stickers"
      >
        <div className="space-y-4">
          <AlertBanner type="error" message={error} />

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={ui.label}>Opening Stock As On Date</label>
              <input
                type="date"
                value={asOf}
                onChange={(e) => setAsOf(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Original Manufacturing Date</label>
              <input
                type="date"
                value={mfgDate}
                onChange={(e) => setMfgDate(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Material Size</label>
              <select
                value={size}
                onChange={(e) => setSize(e.target.value)}
                className={ui.select}
              >
                {master.sizes.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Current Storage Location</label>
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className={ui.select}
              >
                {master.locations.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Original Kiln (optional)</label>
              <select
                value={kiln}
                onChange={(e) => setKiln(e.target.value)}
                className={ui.select}
              >
                <option value="">Optional</option>
                {master.kilns.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Original Screen (optional)</label>
              <select
                value={screen}
                onChange={(e) => setScreen(e.target.value)}
                className={ui.select}
              >
                <option value="">Optional</option>
                {master.screens.map((sc) => (
                  <option key={sc}>{sc}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Original Silo (optional)</label>
              <select
                value={silo}
                onChange={(e) => setSilo(e.target.value)}
                className={ui.select}
              >
                <option value="">Optional</option>
                {master.silos.map((sl) => (
                  <option key={sl}>{sl}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Legacy Lot Reference</label>
              <input
                type="text"
                value={existingLot}
                onChange={(e) => setExistingLot(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>
                Bags Count ({unused.length} ready)
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={bagCount}
                onChange={(e) => setBagCount(Number(e.target.value))}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Weight Entry Method</label>
              <select
                value={weightMethod}
                onChange={(e) =>
                  setWeightMethod(
                    e.target.value === "INDIVIDUAL" ? "INDIVIDUAL" : "AVERAGE"
                  )
                }
                className={ui.select}
              >
                <option value="AVERAGE">Distribute Total Qty</option>
                <option value="INDIVIDUAL">Individual Bag Weights</option>
              </select>
            </div>
            <div>
              <label className={ui.label}>Total Opening Qty MT</label>
              <input
                type="number"
                step="0.001"
                value={totalQty}
                onChange={(e) => setTotalQty(Number(e.target.value))}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>QC Status</label>
              <select
                value={qcMode}
                onChange={(e) =>
                  setQcMode(
                    e.target.value === "PENDING" ? "PENDING" : "APPROVED"
                  )
                }
                className={ui.select}
              >
                <option value="APPROVED">Already QC Approved</option>
                <option value="PENDING">Pending QC</option>
              </select>
            </div>
            <div>
              <label className={ui.label}>Quality Classification</label>
              <select
                value={quality}
                onChange={(e) => setQuality(e.target.value)}
                className={ui.select}
              >
                {master.qualities.map((q) => (
                  <option key={q}>{q}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Purity / CaO % (optional)</label>
              <input
                type="number"
                step="0.01"
                value={purity}
                onChange={(e) => setPurity(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>QC Date (optional)</label>
              <input
                type="date"
                value={qcDate}
                onChange={(e) => setQcDate(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>QC By (optional)</label>
              <select
                value={qcBy}
                onChange={(e) => setQcBy(e.target.value)}
                className={ui.select}
              >
                <option value="">Optional</option>
                {master.qualityTeam
                  .filter((q) => q.active)
                  .map((q) => (
                    <option key={q.id} value={q.name}>
                      {q.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={ui.label}>Remarks</label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className={ui.input}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={generateRows}
              className={ui.btnPrimary}
            >
              Generate Opening Rows
            </button>
            {draftRows.length > 0 && (
              <button
                type="button"
                onClick={saveGroup}
                className={ui.btnTeal}
              >
                Save Group ({draftRows.length} bags)
              </button>
            )}
          </div>

          {draftRows.length > 0 && (
            <div className={ui.tableWrap}>
              <table className="w-full text-left">
                <thead className={ui.thead}>
                  <tr>
                    <th className={ui.th}>#</th>
                    <th className={ui.th}>Barcode</th>
                    <th className={ui.th}>Weight MT</th>
                  </tr>
                </thead>
                <tbody>
                  {draftRows.map((row, idx) => (
                    <tr key={idx} className={ui.tr}>
                      <td className={`${ui.td} text-xs text-zinc-400`}>
                        {idx + 1}
                      </td>
                      <td className={`${ui.td} font-mono font-semibold`}>
                        {row.barcodeNo}
                      </td>
                      <td className={ui.td}>
                        <input
                          type="number"
                          step="0.001"
                          value={row.qty}
                          onChange={(e) =>
                            setDraftRows((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, qty: e.target.value } : r
                              )
                            )
                          }
                          className="w-28 rounded-lg border border-zinc-200 px-2.5 py-1 font-mono text-xs"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </SlideDrawer>
    </div>
  );
}
