"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Boxes,
  Calendar,
  Clock,
  FlaskConical,
  ScanLine,
} from "lucide-react";
import {
  addDaysToYmd,
  fmtDateGB,
  getBagQcDisplay,
  type ShelfInfo,
} from "@/lib/quicklime";
import { BagLabelModal, type LabelBagInfo } from "@/components/BagLabelModal";
import {
  AlertBanner,
  KpiCard,
  PageHeader,
  SlideDrawer,
  StatusBadge,
  SurfaceCard,
  ui,
} from "@/components/ui";

interface StockBag {
  id: string;
  barcodeNo: string;
  qrToken: string;
  stockSource: string;
  batchNo: string;
  lot: string;
  packedDate: string;
  manufacturingDate: string;
  expiryDate?: string;
  kiln: string;
  size: string;
  quality: string;
  qualityApproved: boolean;
  reQcRequired: boolean;
  qty: number;
  location: string;
  shelf: ShelfInfo;
}

interface BatchSummary {
  batchNo: string;
  packedDate: string;
  bagCount: number;
  totalQty: number;
  locations: string[];
  approvedCount: number;
  pendingCount: number;
  dispatchedCount: number;
  availableCount: number;
  shelf: ShelfInfo;
}

const SHELF_FILTERS = [
  { value: "", label: "All Stock" },
  { value: "SAFE", label: "Safe" },
  { value: "WARNING", label: "Warning (1st+2nd)" },
  { value: "1ST WARNING", label: "1st Warning" },
  { value: "2ND WARNING", label: "2nd Warning" },
  { value: "DEAD WARNING", label: "Dead Warning" },
  { value: "EXPIRED", label: "Expired" },
] as const;

function normalizeShelfBucket(raw?: string): string {
  const upper = (raw ?? "").trim().toUpperCase();
  return SHELF_FILTERS.some((f) => f.value === upper) ? upper : "";
}

function matchesShelfFilter(shelfText: string, filter: string): boolean {
  if (!filter) return true;
  if (filter === "WARNING") {
    return shelfText === "1ST WARNING" || shelfText === "2ND WARNING";
  }
  return shelfText === filter;
}

export function StockClient({
  bags: initialBags,
  batchSummaries: initialBatchSummaries,
  summary: initialSummary,
  initialBucket = "",
  locations = [],
  today = new Date().toISOString().slice(0, 10),
  canEditExpiry = true,
}: {
  bags: StockBag[];
  batchSummaries: BatchSummary[];
  summary: {
    totalAvailable: number;
    totalQty: number;
    pendingQc: number;
    counts: Record<string, number>;
  };
  initialBucket?: string;
  locations?: string[];
  today?: string;
  canEditExpiry?: boolean;
}) {
  const router = useRouter();
  const [bags, setBags] = useState<StockBag[]>(initialBags);
  const [batchSummaries, setBatchSummaries] = useState<BatchSummary[]>(
    initialBatchSummaries
  );
  const [summary, setSummary] = useState(initialSummary);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(() =>
    normalizeShelfBucket(initialBucket)
  );
  const [scanCode, setScanCode] = useState("");
  const [labelBag, setLabelBag] = useState<LabelBagInfo | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [expiryDrawerIds, setExpiryDrawerIds] = useState<string[] | null>(null);
  const [newExpiryDate, setNewExpiryDate] = useState("");
  const [moveLocation, setMoveLocation] = useState("");
  const [expiryRemarks, setExpiryRemarks] = useState("");
  const [savingExpiry, setSavingExpiry] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bags.filter((b) => {
      if (!matchesShelfFilter(b.shelf.text, statusFilter)) return false;
      if (
        q &&
        ![b.barcodeNo, b.batchNo, b.lot, b.size, b.location, b.quality]
          .join(" ")
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [bags, search, statusFilter]);

  const selectedBatchSummary = useMemo(() => {
    const query = search.trim().toUpperCase();
    if (!query.startsWith("PB-")) return null;
    return batchSummaries.find((batch) => batch.batchNo.toUpperCase() === query) ?? null;
  }, [batchSummaries, search]);

  const allFilteredChecked =
    filtered.length > 0 && filtered.every((b) => selectedIds.has(b.id));

  async function reloadStock() {
    const res = await fetch("/api/stock");
    if (!res.ok) return;
    const data = (await res.json()) as {
      bags: StockBag[];
      batchSummaries: BatchSummary[];
      summary: typeof initialSummary;
    };
    setBags(data.bags);
    setBatchSummaries(data.batchSummaries);
    setSummary(data.summary);
  }

  function openExpiryDrawer(targetIds: string[]) {
    if (!canEditExpiry || targetIds.length === 0) return;
    setError(null);
    setNotice(null);
    const firstBag = bags.find((b) => b.id === targetIds[0]);
    const suggested =
      firstBag?.expiryDate ||
      firstBag?.shelf.endDate ||
      addDaysToYmd(today, 45);
    setExpiryDrawerIds(targetIds);
    setNewExpiryDate(suggested);
    setMoveLocation("");
    setExpiryRemarks("");
  }

  async function saveExpiryUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!expiryDrawerIds || expiryDrawerIds.length === 0) return;
    setError(null);
    setNotice(null);
    setSavingExpiry(true);
    try {
      const res = await fetch("/api/stock", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bagIds: expiryDrawerIds,
          expiryDate: newExpiryDate,
          location: moveLocation,
          remarks: expiryRemarks,
        }),
      });
      const data = (await res.json()) as {
        updatedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to update bag expiry date.");
        return;
      }
      setNotice(
        `Updated Expiry Date to ${fmtDateGB(newExpiryDate)} for ${data.updatedCount ?? expiryDrawerIds.length} bag(s)${moveLocation ? ` and moved to ${moveLocation}` : ""}.`
      );
      setExpiryDrawerIds(null);
      setSelectedIds(new Set());
      await reloadStock();
    } finally {
      setSavingExpiry(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Logistics & Yard"
        title="Live Inventory & Shelf Life"
        description="Manage unallocated jumbo bags, update bag expiry dates directly, and track shelf-life brackets."
        actions={
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (scanCode.trim()) {
                router.push(
                  `/scanner?code=${encodeURIComponent(scanCode.trim())}`
                );
              }
            }}
            className="flex w-full gap-2 sm:w-auto"
          >
            <input
              type="text"
              value={scanCode}
              onChange={(e) => setScanCode(e.target.value)}
              placeholder="Trace barcode (e.g. 00004)..."
              className="min-h-[40px] min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 font-mono text-base outline-none focus:border-teal-600 sm:min-h-0 sm:w-56 sm:text-xs"
            />
            <button type="submit" className={`${ui.btnTeal} shrink-0`}>
              <ScanLine className="h-3.5 w-3.5" />
              Trace Bag
            </button>
          </form>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <KpiCard
          label="Available Bags"
          value={summary.totalAvailable}
          tone="zinc"
          icon={<Boxes className="h-4 w-4" />}
        />
        <KpiCard
          label="Available Tonnage"
          value={`${summary.totalQty.toFixed(3)} MT`}
          tone="teal"
          icon={<Boxes className="h-4 w-4" />}
        />
        <KpiCard
          label="Pending QC / Re-QC"
          value={summary.pendingQc}
          sublabel={
            summary.pendingQc > 0
              ? "Open Lab QC queue →"
              : "All batches inspected"
          }
          tone="amber"
          href="/quality"
          icon={<FlaskConical className="h-4 w-4" />}
        />
        <KpiCard
          label="Expired Units"
          value={summary.counts.EXPIRED ?? 0}
          sublabel="Click to toggle EXPIRED filter"
          tone={(summary.counts.EXPIRED ?? 0) > 0 ? "rose" : "emerald"}
          onClick={() =>
            setStatusFilter((prev) => (prev === "EXPIRED" ? "" : "EXPIRED"))
          }
          icon={<AlertTriangle className="h-4 w-4" />}
        />
      </div>

      <AlertBanner type="error" message={error} />
      <AlertBanner type="success" message={notice} />

      {selectedBatchSummary && (
        <SurfaceCard
          title={`Batch Summary — ${selectedBatchSummary.batchNo}`}
          subtitle="Customer-facing packing batch details"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Packed Date</div>
              <div className="mt-1 text-sm font-bold text-zinc-950">{fmtDateGB(selectedBatchSummary.packedDate)}</div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Bags / Quantity</div>
              <div className="mt-1 text-sm font-bold text-zinc-950">
                {selectedBatchSummary.bagCount} bags • {selectedBatchSummary.totalQty.toFixed(3)} MT
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Warehouse</div>
              <div className="mt-1 text-sm font-bold text-zinc-950">
                {selectedBatchSummary.locations.join(", ")}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">QC / Dispatch</div>
              <div className="mt-1 text-sm font-bold text-zinc-950">
                {selectedBatchSummary.approvedCount} approved • {selectedBatchSummary.dispatchedCount} dispatched
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Available</div>
              <div className="mt-1 text-sm font-bold text-zinc-950">
                {selectedBatchSummary.availableCount} bags
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Pending QC</div>
              <div className="mt-1 text-sm font-bold text-zinc-950">
                {selectedBatchSummary.pendingCount} bags
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Shelf End</div>
              <div className="mt-1 text-sm font-bold text-zinc-950">
                {selectedBatchSummary.shelf.endDate ? fmtDateGB(selectedBatchSummary.shelf.endDate) : "-"}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              <div className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Days Remaining</div>
              <div className="mt-1 text-sm font-bold text-zinc-950">
                {selectedBatchSummary.shelf.days != null
                  ? `${selectedBatchSummary.shelf.days} days • ${selectedBatchSummary.shelf.text}`
                  : selectedBatchSummary.shelf.text}
              </div>
            </div>
          </div>
        </SurfaceCard>
      )}

      <SurfaceCard
        title="Bag Inventory Ledger"
        action={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            {canEditExpiry && selectedIds.size > 0 && (
              <button
                type="button"
                onClick={() => openExpiryDrawer(Array.from(selectedIds))}
                className={ui.btnTeal}
              >
                <Calendar className="h-3.5 w-3.5" />
                Change Expiry ({selectedIds.size})
              </button>
            )}
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter barcode, batch, lot, size..."
              className="min-h-[40px] w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-1.5 text-base outline-none focus:border-teal-600 focus:bg-white sm:min-h-0 sm:w-64 sm:text-xs"
            />
          </div>
        }
      >
        <div className="no-scrollbar mb-4 flex flex-nowrap gap-1.5 overflow-x-auto sm:flex-wrap">
          {SHELF_FILTERS.map((sf) => (
            <button
              key={sf.value || "ALL"}
              type="button"
              onClick={() => setStatusFilter(sf.value)}
              className={`shrink-0 whitespace-nowrap rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition sm:py-1 ${
                statusFilter === sf.value
                  ? "border-zinc-900 bg-zinc-900 text-white"
                  : "border-zinc-200 bg-zinc-50 text-zinc-600 hover:text-zinc-950"
              }`}
            >
              {sf.label}
            </button>
          ))}
        </div>

        <div className="space-y-2.5 md:hidden">
          {filtered.map((b) => {
            const shelfTone =
              b.shelf.cls === "safe"
                ? "emerald"
                : b.shelf.cls === "expired" || b.shelf.cls === "dead"
                  ? "rose"
                  : "amber";
            return (
              <div
                key={b.id}
                className="space-y-2 rounded-2xl border border-zinc-200/85 bg-zinc-50/50 p-3.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <label className="flex items-start gap-2.5">
                    {canEditExpiry && (
                      <input
                        type="checkbox"
                        checked={selectedIds.has(b.id)}
                        onChange={(e) => {
                          const next = new Set(selectedIds);
                          if (e.target.checked) next.add(b.id);
                          else next.delete(b.id);
                          setSelectedIds(next);
                        }}
                        className="mt-0.5 h-4 w-4 accent-teal-700"
                      />
                    )}
                    <div>
                      <div className="font-mono text-sm font-bold text-zinc-950">
                        {b.barcodeNo}
                      </div>
                      <div className="font-mono text-[11px] text-zinc-500">
                        {b.lot} • Packed {fmtDateGB(b.packedDate)}
                      </div>
                    </div>
                  </label>
                  <div className="text-right">
                    <StatusBadge tone={shelfTone}>
                      <Clock className="mr-1 h-3 w-3" />
                      {b.shelf.text}{" "}
                      {b.shelf.days != null ? `(${b.shelf.days}d)` : ""}
                    </StatusBadge>
                    {b.shelf.endDate && (
                      <div className="mt-1 text-[10px] text-zinc-500">
                        Exp: {fmtDateGB(b.shelf.endDate)}
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-zinc-700">
                  {b.size} • <span className="font-mono">{b.qty.toFixed(3)} MT</span>{" "}
                  • {b.location} ({b.kiln})
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/70 pt-2">
                  {(() => {
                    const qcInfo = getBagQcDisplay(b);
                    return (
                      <StatusBadge tone={qcInfo.tone}>{qcInfo.label}</StatusBadge>
                    );
                  })()}
                  <div className="flex items-center gap-1.5">
                    {canEditExpiry && (
                      <button
                        type="button"
                        onClick={() => openExpiryDrawer([b.id])}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1 text-[11px] font-semibold text-teal-800"
                      >
                        <Calendar className="h-3 w-3" />
                        Expiry
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setLabelBag({
                          barcodeNo: b.barcodeNo,
                          qrToken: b.qrToken,
                          manufacturingDate: b.manufacturingDate,
                          packedDate: b.packedDate,
                          size: b.size,
                          qty: b.qty,
                          quality: b.quality,
                          qualityApproved: b.qualityApproved,
                        })
                      }
                      className="inline-flex min-h-[34px] items-center rounded-xl border border-zinc-200 bg-white px-3 py-1 text-[11px] font-semibold text-zinc-700"
                    >
                      Label
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className={`hidden md:block ${ui.tableWrap}`}>
          <table className="w-full min-w-[1050px] text-left">
            <thead className={ui.thead}>
              <tr>
                {canEditExpiry && (
                  <th className={ui.th}>
                    <input
                      type="checkbox"
                      checked={allFilteredChecked}
                      onChange={(e) => {
                        const next = new Set(selectedIds);
                        if (e.target.checked) {
                          filtered.forEach((b) => next.add(b.id));
                        } else {
                          filtered.forEach((b) => next.delete(b.id));
                        }
                        setSelectedIds(next);
                      }}
                      className="h-3.5 w-3.5 accent-teal-700"
                    />
                  </th>
                )}
                <th className={ui.th}>Barcode</th>
                <th className={ui.th}>Lot / Packed</th>
                <th className={ui.th}>Source &amp; Kiln</th>
                <th className={ui.th}>Size &amp; Weight</th>
                <th className={ui.th}>QC Grade</th>
                <th className={ui.th}>Location</th>
                <th className={ui.th}>Expiry Date &amp; Status</th>
                <th className={ui.th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((b) => {
                const shelfTone =
                  b.shelf.cls === "safe"
                    ? "emerald"
                    : b.shelf.cls === "expired" || b.shelf.cls === "dead"
                      ? "rose"
                      : "amber";
                return (
                  <tr key={b.id} className={ui.tr}>
                    {canEditExpiry && (
                      <td className={ui.td}>
                        <input
                          type="checkbox"
                          checked={selectedIds.has(b.id)}
                          onChange={(e) => {
                            const next = new Set(selectedIds);
                            if (e.target.checked) next.add(b.id);
                            else next.delete(b.id);
                            setSelectedIds(next);
                          }}
                          className="h-3.5 w-3.5 accent-teal-700"
                        />
                      </td>
                    )}
                    <td className={`${ui.td} font-mono font-bold text-zinc-950`}>
                      {b.barcodeNo}
                    </td>
                    <td className={ui.td}>
                      <div className="font-mono text-xs">{b.lot}</div>
                      <div className="text-[11px] text-zinc-400">
                        {fmtDateGB(b.packedDate)}
                      </div>
                    </td>
                    <td className={ui.td}>
                      <div className="text-xs font-medium text-zinc-700">
                        {b.stockSource === "OPENING_STOCK"
                          ? "Opening"
                          : "Normal"}
                      </div>
                      <div className="text-[11px] text-zinc-400">{b.kiln}</div>
                    </td>
                    <td className={ui.td}>
                      {b.size} •{" "}
                      <span className="font-mono">{b.qty.toFixed(3)} MT</span>
                    </td>
                    <td className={ui.td}>
                      {(() => {
                        const qcInfo = getBagQcDisplay(b);
                        return (
                          <StatusBadge tone={qcInfo.tone}>
                            {qcInfo.label}
                          </StatusBadge>
                        );
                      })()}
                    </td>
                    <td className={ui.td}>{b.location}</td>
                    <td className={ui.td}>
                      <div className="space-y-1">
                        <StatusBadge tone={shelfTone}>
                          <Clock className="mr-1 h-3 w-3" />
                          {b.shelf.text}{" "}
                          {b.shelf.days != null ? `(${b.shelf.days}d)` : ""}
                        </StatusBadge>
                        {b.shelf.endDate && (
                          <div className="text-[11px] text-zinc-500">
                            Exp: {fmtDateGB(b.shelf.endDate)}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className={ui.td}>
                      <div className="flex items-center gap-1.5">
                        {canEditExpiry && (
                          <button
                            type="button"
                            onClick={() => openExpiryDrawer([b.id])}
                            className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                          >
                            <Calendar className="h-3 w-3" />
                            Change Date
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setLabelBag({
                              barcodeNo: b.barcodeNo,
                              qrToken: b.qrToken,
                              manufacturingDate: b.manufacturingDate,
                              packedDate: b.packedDate,
                              size: b.size,
                              qty: b.qty,
                              quality: b.quality,
                              qualityApproved: b.qualityApproved,
                            })
                          }
                          className="rounded-lg border border-zinc-200 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                        >
                          Label
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SurfaceCard>

      <SlideDrawer
        open={Boolean(expiryDrawerIds && expiryDrawerIds.length > 0)}
        onClose={() => setExpiryDrawerIds(null)}
        title={`Change Expiry Date (${expiryDrawerIds?.length ?? 0} Bag${(expiryDrawerIds?.length ?? 0) === 1 ? "" : "s"})`}
        subtitle="Original Packed Date stays untouched. Set any new expiry date directly."
      >
        <form onSubmit={saveExpiryUpdate} className="space-y-4">
          <AlertBanner type="error" message={error} />

          <div>
            <label className={ui.label}>New Expiry Date *</label>
            <input
              type="date"
              required
              value={newExpiryDate}
              onChange={(e) => setNewExpiryDate(e.target.value)}
              className={ui.input}
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[15, 30, 45].map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() =>
                    setNewExpiryDate(
                      addDaysToYmd(newExpiryDate || today, days)
                    )
                  }
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:border-teal-500 hover:bg-teal-50 hover:text-teal-800"
                >
                  +{days} Days
                </button>
              ))}
            </div>
          </div>

          {locations.length > 0 && (
            <div>
              <label className={ui.label}>
                Move Storage Location (Optional)
              </label>
              <select
                value={moveLocation}
                onChange={(e) => setMoveLocation(e.target.value)}
                className={ui.select}
              >
                <option value="">Keep current location</option>
                {locations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className={ui.label}>Reason / Notes (Optional)</label>
            <input
              type="text"
              value={expiryRemarks}
              onChange={(e) => setExpiryRemarks(e.target.value)}
              placeholder="e.g. Moved to dry warehouse store"
              className={ui.input}
            />
          </div>

          <button
            type="submit"
            disabled={savingExpiry}
            className={`${ui.btnTeal} w-full py-2.5`}
          >
            {savingExpiry ? "Updating..." : "Save Expiry Date"}
          </button>
        </form>
      </SlideDrawer>

      <BagLabelModal bag={labelBag} onClose={() => setLabelBag(null)} />
    </div>
  );
}
