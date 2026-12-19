"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Boxes, Plus, Scale, Truck } from "lucide-react";
import { fmtDateGB } from "@/lib/quicklime";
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

interface AvailableBag {
  id: string;
  barcodeNo: string;
  batchNo: string;
  lot: string;
  packedDate: string;
  size: string;
  quality: string;
  qty: number;
  location: string;
  shelf: { text: string; days: number | null };
}

interface OpenPO {
  id: string;
  poNumber: string;
  customerName: string;
  size: string;
  quality: string;
  destination: string;
  qty: number;
  approved: number;
  balance: number;
}

interface DispatchBatchRow {
  id: string;
  truckBatchId: string;
  dispatchDate: string;
  transporterName: string;
  vehicle: string;
  invoice: string;
  customer: string;
  sizesText: string;
  bagsCount: number;
  packingTotalQty: number;
  weighbridgeWeight: number;
  weightDifference: number;
  weightVariancePct: number;
  lotsCount: number;
  oldestPacked: string;
  newestPacked: string;
  loadedBy: string;
  qcStatus: string;
}

export function DispatchClient({
  master,
  initialAvailable,
  initialOpenPOs,
  initialBatches,
  initialShareMonth,
  initialTransporterShare,
  initialTotalQty,
  initialTotalTrucks,
  today,
  initialPoId = "",
}: {
  master: MasterSnapshot;
  initialAvailable: AvailableBag[];
  initialOpenPOs: OpenPO[];
  initialBatches: DispatchBatchRow[];
  initialShareMonth: string;
  initialTransporterShare: Array<{
    name: string;
    qty: number;
    trips: number;
  }>;
  initialTotalQty: number;
  initialTotalTrucks: number;
  today: string;
  initialPoId?: string;
}) {
  const [available, setAvailable] = useState<AvailableBag[]>(initialAvailable);
  const [openPOs, setOpenPOs] = useState<OpenPO[]>(initialOpenPOs);
  const [batches, setBatches] = useState<DispatchBatchRow[]>(initialBatches);
  const [shareMonth, setShareMonth] = useState(initialShareMonth);
  const [transporterShare, setTransporterShare] = useState(
    initialTransporterShare
  );
  const [shareTotalQty, setShareTotalQty] = useState(initialTotalQty);
  const [shareTotalTrucks, setShareTotalTrucks] = useState(initialTotalTrucks);

  const matchedInitialPo = initialPoId
    ? initialOpenPOs.find((p) => p.id === initialPoId)
    : undefined;

  const [tab, setTab] = useState<"history" | "fifo" | "transporters">(
    "history"
  );
  const [drawerOpen, setDrawerOpen] = useState(Boolean(matchedInitialPo));

  const defaultLoadedBy =
    master.packingTeam.find((p) => p.id === master.defaultPackingPersonId)
      ?.name ??
    master.packingTeam.find((p) => p.active)?.name ??
    "";

  const [dispatchDate, setDispatchDate] = useState(today);
  const [transporterId, setTransporterId] = useState(
    master.transporters.find((t) => t.active)?.id ?? ""
  );
  const [vehicle, setVehicle] = useState("");
  const [invoice, setInvoice] = useState("");
  const [poId, setPoId] = useState(matchedInitialPo?.id ?? "");
  const [customer, setCustomer] = useState(
    matchedInitialPo?.customerName ?? ""
  );
  const [destination, setDestination] = useState(
    matchedInitialPo?.destination ?? ""
  );
  const [size, setSize] = useState(
    matchedInitialPo?.size ?? master.sizes[0] ?? ""
  );
  const [quality, setQuality] = useState(
    matchedInitialPo?.quality ?? master.qualities[0] ?? ""
  );
  const [requiredLoadQty, setRequiredLoadQty] = useState("3");
  const [loadingShift, setLoadingShift] = useState(master.shifts[0] ?? "A");
  const [loadedBy, setLoadedBy] = useState(defaultLoadedBy);
  const [weighbridgeWeight, setWeighbridgeWeight] = useState("");

  const [selectedBagIds, setSelectedBagIds] = useState<string[]>([]);
  const [selectionMode, setSelectionMode] = useState<"" | "FIFO" | "MANUAL">(
    ""
  );
  const [batchFilter, setBatchFilter] = useState("");
  const [batchSources, setBatchSources] = useState<string[]>([]);
  const selectedPo = openPOs.find((po) => po.id === poId) ?? null;

  const selectPo = (nextPoId: string) => {
    setPoId(nextPoId);
    const po = openPOs.find((p) => p.id === nextPoId);
    if (po) {
      setSize(po.size);
      setQuality(po.quality);
      setCustomer(po.customerName);
      setDestination(po.destination);
    }
  };
  const [fifoFilterSize, setFifoFilterSize] = useState("");
  const [fifoFilterQuality, setFifoFilterQuality] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function reload(nextMonth = shareMonth) {
    const res = await fetch(
      `/api/dispatch?shareMonth=${encodeURIComponent(nextMonth)}`
    );
    if (!res.ok) return;
    const data = (await res.json()) as {
      availableBags: AvailableBag[];
      openPOs: OpenPO[];
      batches: DispatchBatchRow[];
      transporterShare: typeof transporterShare;
      transporterTotalQty: number;
      transporterTotalTrucks: number;
    };
    setAvailable(data.availableBags);
    setOpenPOs(data.openPOs);
    setBatches(data.batches);
    setTransporterShare(data.transporterShare);
    setShareTotalQty(data.transporterTotalQty);
    setShareTotalTrucks(data.transporterTotalTrucks);
  }

  const batchNumbers = useMemo(
    () => Array.from(new Set(available.map((bag) => bag.batchNo).filter(Boolean))).sort(),
    [available]
  );

  const eligibleForTruck = useMemo(
    () =>
      available.filter(
        (bag) =>
          bag.quality === quality &&
          bag.size === size &&
          batchSources.includes(bag.batchNo)
      ),
    [available, size, quality, batchSources]
  );

  function applyFifoSelection() {
    setError(null);
    const target = Number(requiredLoadQty);
    if (!(target > 0)) {
      setError("Enter a required load quantity greater than 0 MT.");
      return;
    }
    if (!poId || batchSources.length === 0) {
      setError("Select a Customer PO and at least one Batch Source.");
      return;
    }

    const matches: AvailableBag[] = [];
    let selectedQty = 0;
    for (const bag of eligibleForTruck) {
      if (selectedQty >= target) break;
      matches.push(bag);
      selectedQty += bag.qty;
    }
    if (matches.length === 0) {
      setError("No QC-approved bags match this PO and batch.");
      return;
    }

    setSelectedBagIds(matches.map((bag) => bag.id));
    setSelectionMode("FIFO");
  }

  function enableManualSelection() {
    if (!poId || batchSources.length === 0) {
      setError("Select a Customer PO and at least one Batch Source.");
      return;
    }
    setSelectionMode("MANUAL");
    setSelectedBagIds([]);
  }

  async function saveDispatch() {
    setError(null);
    setNotice(null);
    if (selectedBagIds.length === 0 || selectedBagIds.some((id) => !id)) {
      setError("Select all bags before saving dispatch.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dispatchDate,
          transporterId,
          vehicle,
          invoice,
          poId,
          customer,
          destination,
          size,
          quality,
          primaryBags: selectedBagIds.length,
          alternateSize: "",
          alternateBags: 0,
          alternateApproval: "",
          loadingShift,
          loadedBy,
          weighbridgeWeight: Number(weighbridgeWeight),
          bagIds: selectedBagIds,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to save truck dispatch.");
        return;
      }
      setSelectedBagIds([]);
      setSelectionMode("");
      setBatchSources([]);
      setBatchFilter("");
      setVehicle("");
      setInvoice("");
      setWeighbridgeWeight("");
      setDrawerOpen(false);
      setNotice("Truck loading saved and routed to Gate Dispatch QC.");
      await reload();
    } finally {
      setSaving(false);
    }
  }

  const chosenBags = selectedBagIds
    .map((id) => available.find((b) => b.id === id))
    .filter((b): b is AvailableBag => Boolean(b));
  const batchSourceSummaries = batchSources.map((batchNo) => {
    const batchBags = available.filter((bag) => bag.batchNo === batchNo);
    const selectedQty = chosenBags
      .filter((bag) => bag.batchNo === batchNo)
      .reduce((sum, bag) => sum + bag.qty, 0);
    const totalQty = batchBags.reduce((sum, bag) => sum + bag.qty, 0);
    return {
      batchNo,
      totalQty,
      selectedQty,
      remainingQty: Math.max(0, totalQty - selectedQty),
    };
  });
  const packedTotal = chosenBags.reduce((s, b) => s + b.qty, 0);
  const poBalanceAfterTruck = selectedPo
    ? Math.max(0, selectedPo.balance - packedTotal)
    : null;
  const wb = Number(weighbridgeWeight || 0);
  const diff = wb - packedTotal;
  const variancePct = packedTotal ? (diff / packedTotal) * 100 : 0;

  const fifoFiltered = available.filter((b) => {
    if (fifoFilterSize && b.size !== fifoFilterSize) return false;
    if (fifoFilterQuality && b.quality !== fifoFilterQuality) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Logistics & Yard"
        title="Truck Loading & Dispatch Ledger"
        description="Assemble FIFO or manual truck loads against open POs with weighbridge variance monitoring."
        actions={
          <button
            type="button"
            onClick={() => {
              setError(null);
              setDrawerOpen(true);
            }}
            className={ui.btnTeal}
          >
            <Plus className="h-3.5 w-3.5" />
            Load New Truck
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4">
        <KpiCard
          label="Ready QC-Approved Bags"
          value={available.length}
          tone="teal"
          icon={<Boxes className="h-4 w-4" />}
        />
        <KpiCard
          label="Monthly Approved Tonnage"
          value={`${shareTotalQty.toFixed(3)} MT`}
          tone="emerald"
          icon={<Scale className="h-4 w-4" />}
        />
        <KpiCard
          label="Monthly Approved Trucks"
          value={shareTotalTrucks}
          tone="zinc"
          icon={<Truck className="h-4 w-4" />}
        />
      </div>

      <AlertBanner
        type="success"
        message={notice}
        action={
          <Link href="/dispatch-qc" className={ui.btnTeal}>
            Approve at Gate QC
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />

      <SurfaceCard
        title="Dispatch Operations"
        action={
          <div className="no-scrollbar flex w-full overflow-x-auto rounded-xl border border-zinc-200 bg-zinc-50 p-1 sm:inline-flex sm:w-auto">
            {(
              [
                ["history", `Dispatches (${batches.length})`],
                ["fifo", `FIFO Queue (${available.length})`],
                ["transporters", "Transporter Share"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:py-1 ${
                  tab === k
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
        {tab === "history" && (
          <>
            <div className="space-y-2.5 md:hidden">
              {batches.map((b) => (
                <div
                  key={b.id}
                  className="space-y-2 rounded-2xl border border-zinc-200/85 bg-zinc-50/50 p-3.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-sm font-bold text-zinc-950">
                        {b.vehicle}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {fmtDateGB(b.dispatchDate)} • {b.transporterName}
                      </div>
                    </div>
                    <StatusBadge
                      tone={
                        b.qcStatus === "Approved"
                          ? "emerald"
                          : b.qcStatus === "Rejected"
                            ? "rose"
                            : "amber"
                      }
                    >
                      {b.qcStatus}
                    </StatusBadge>
                  </div>
                  <div>
                    <div className="font-medium text-zinc-900">
                      {b.customer}
                    </div>
                    <div className="font-mono text-[11px] text-zinc-500">
                      {b.invoice || "No invoice"} • {b.sizesText} ({b.bagsCount}{" "}
                      bags)
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/70 pt-2 font-mono text-[11px]">
                    <span>
                      Pack/WB: {b.packingTotalQty.toFixed(3)} /{" "}
                      {b.weighbridgeWeight.toFixed(3)} MT
                    </span>
                    <span
                      className={
                        Math.abs(b.weightDifference) > 0.1
                          ? "font-bold text-rose-700"
                          : "text-zinc-600"
                      }
                    >
                      Var: {b.weightDifference >= 0 ? "+" : ""}
                      {b.weightDifference.toFixed(3)} MT
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <div className={`hidden md:block ${ui.tableWrap}`}>
              <table className="w-full min-w-[1050px] text-left">
              <thead className={ui.thead}>
                <tr>
                  <th className={ui.th}>Date &amp; Truck</th>
                  <th className={ui.th}>Customer &amp; Invoice</th>
                  <th className={ui.th}>Size Mix &amp; Bags</th>
                  <th className={ui.th}>Packing vs Weighbridge</th>
                  <th className={ui.th}>Variance</th>
                  <th className={ui.th}>Gate QC</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id} className={ui.tr}>
                    <td className={ui.td}>
                      <div className="font-mono font-bold text-zinc-950">
                        {b.vehicle}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {fmtDateGB(b.dispatchDate)} • {b.transporterName}
                      </div>
                    </td>
                    <td className={ui.td}>
                      <div className="font-medium text-zinc-900">
                        {b.customer}
                      </div>
                      <div className="font-mono text-xs text-zinc-500">
                        {b.invoice || "No invoice"}
                      </div>
                    </td>
                    <td className={ui.td}>
                      <div>{b.sizesText}</div>
                      <div className="text-[11px] text-zinc-400">
                        {b.bagsCount} bags
                      </div>
                    </td>
                    <td className={`${ui.td} font-mono text-xs`}>
                      {b.packingTotalQty.toFixed(3)} /{" "}
                      {b.weighbridgeWeight.toFixed(3)} MT
                    </td>
                    <td className={`${ui.td} font-mono text-xs`}>
                      <span
                        className={
                          Math.abs(b.weightDifference) > 0.1
                            ? "font-bold text-rose-700"
                            : "text-zinc-700"
                        }
                      >
                        {b.weightDifference >= 0 ? "+" : ""}
                        {b.weightDifference.toFixed(3)} MT
                      </span>
                    </td>
                    <td className={ui.td}>
                      <StatusBadge
                        tone={
                          b.qcStatus === "Approved"
                            ? "emerald"
                            : b.qcStatus === "Rejected"
                              ? "rose"
                              : "amber"
                        }
                      >
                        {b.qcStatus}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </>
        )}

        {tab === "fifo" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <select
                value={fifoFilterSize}
                onChange={(e) => setFifoFilterSize(e.target.value)}
                className="min-h-[40px] rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-sm sm:min-h-0 sm:text-xs"
              >
                <option value="">All Sizes</option>
                {master.sizes.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <select
                value={fifoFilterQuality}
                onChange={(e) => setFifoFilterQuality(e.target.value)}
                className="min-h-[40px] rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-sm sm:min-h-0 sm:text-xs"
              >
                <option value="">All Qualities</option>
                {master.qualities.map((q) => (
                  <option key={q}>{q}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2.5 md:hidden">
              {fifoFiltered.map((b, idx) => (
                <div
                  key={b.id}
                  className="space-y-1.5 rounded-2xl border border-zinc-200/85 bg-zinc-50/50 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-zinc-950">
                      <span className="mr-1.5 text-teal-700">#{idx + 1}</span>
                      {b.barcodeNo}
                    </span>
                    <StatusBadge
                      tone={
                        (b.shelf.days ?? 99) <= 5
                          ? "rose"
                          : (b.shelf.days ?? 99) <= 15
                            ? "amber"
                            : "emerald"
                      }
                    >
                      {b.shelf.text}{" "}
                      {b.shelf.days != null ? `(${b.shelf.days}d)` : ""}
                    </StatusBadge>
                  </div>
                  <div className="text-zinc-700">
                    {b.size} • {b.quality} ({b.qty.toFixed(3)} MT)
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-zinc-500">
                    <span className="font-mono">{b.lot}</span>
                    <span>
                      {fmtDateGB(b.packedDate)} • {b.location}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <div className={`hidden md:block ${ui.tableWrap}`}>
              <table className="w-full min-w-[900px] text-left">
                <thead className={ui.thead}>
                  <tr>
                    <th className={ui.th}>FIFO Rank</th>
                    <th className={ui.th}>Barcode</th>
                    <th className={ui.th}>Lot / Packed</th>
                    <th className={ui.th}>Spec / Weight</th>
                    <th className={ui.th}>Location</th>
                    <th className={ui.th}>Shelf Remaining</th>
                  </tr>
                </thead>
                <tbody>
                  {fifoFiltered.map((b, idx) => (
                    <tr key={b.id} className={ui.tr}>
                      <td className={`${ui.td} font-mono font-bold text-teal-700`}>
                        #{idx + 1}
                      </td>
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
                        {b.size} • {b.quality} ({b.qty.toFixed(3)} MT)
                      </td>
                      <td className={ui.td}>{b.location}</td>
                      <td className={ui.td}>
                        <StatusBadge
                          tone={
                            (b.shelf.days ?? 99) <= 5
                              ? "rose"
                              : (b.shelf.days ?? 99) <= 15
                                ? "amber"
                                : "emerald"
                          }
                        >
                          {b.shelf.text}{" "}
                          {b.shelf.days != null ? `(${b.shelf.days}d)` : ""}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "transporters" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs text-zinc-500">
                Approved Monthly Dispatch Share
              </div>
              <input
                type="month"
                value={shareMonth}
                onChange={(e) => {
                  setShareMonth(e.target.value);
                  void reload(e.target.value);
                }}
                className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs"
              />
            </div>
            {transporterShare.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-200 py-8 text-center text-xs text-zinc-400">
                No approved dispatches in {shareMonth}.
              </div>
            ) : (
              <div className="space-y-3">
                {transporterShare.map((r) => {
                  const pct = shareTotalQty ? (r.qty / shareTotalQty) * 100 : 0;
                  return (
                    <div
                      key={r.name}
                      className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-4"
                    >
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="font-semibold text-zinc-950">
                          {r.name} ({r.trips} trips)
                        </span>
                        <span className="font-mono font-bold text-teal-800">
                          {r.qty.toFixed(3)} MT ({pct.toFixed(1)}%)
                        </span>
                      </div>
                      <ProgressBar pct={pct} tone="teal" />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </SurfaceCard>

      <SlideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Assemble Truck Loading Batch"
        subtitle="Select PO, truck weight, and load bags via FIFO priority or manual scan"
      >
        <div className="space-y-4">
          <AlertBanner type="error" message={error} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={ui.label}>Dispatch Date</label>
              <input
                type="date"
                value={dispatchDate}
                onChange={(e) => setDispatchDate(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Transporter</label>
              <select
                value={transporterId}
                onChange={(e) => setTransporterId(e.target.value)}
                className={ui.select}
              >
                <option value="">Select transporter</option>
                {master.transporters
                  .filter((t) => t.active)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code ? `${t.code} - ` : ""}
                      {t.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Truck Number *</label>
              <input
                type="text"
                value={vehicle}
                onChange={(e) => setVehicle(e.target.value.toUpperCase())}
                placeholder="e.g. MH12TR4092"
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Invoice No.</label>
              <input
                type="text"
                value={invoice}
                onChange={(e) => setInvoice(e.target.value)}
                className={ui.input}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={ui.label}>Customer PO *</label>
              <select
                value={poId}
                onChange={(e) => selectPo(e.target.value)}
                className={ui.select}
              >
                <option value="">Select open PO</option>
                {openPOs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.customerName} • {p.poNumber} • Bal {p.balance.toFixed(3)}{" "}
                    MT
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Customer</label>
              <input
                type="text"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Destination</label>
              <input
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>PO Required Size</label>
              <input
                value={size}
                readOnly
                className={`${ui.input} bg-zinc-50 text-zinc-600`}
              />
            </div>
            <div>
              <label className={ui.label}>Required Quality</label>
              <input
                value={quality}
                readOnly
                className={`${ui.input} bg-zinc-50 text-zinc-600`}
              />
            </div>
            <div>
              <label className={ui.label}>Required Load (MT) *</label>
              <input
                type="number"
                step="0.001"
                min={0}
                value={requiredLoadQty}
                onChange={(e) => setRequiredLoadQty(e.target.value)}
                className={`${ui.input} font-mono`}
              />
            </div>
            <div>
              <label className={ui.label}>Loading Shift</label>
              <select
                value={loadingShift}
                onChange={(e) => setLoadingShift(e.target.value)}
                className={ui.select}
              >
                {master.shifts.map((sh) => (
                  <option key={sh}>{sh}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Loaded By</label>
              <select
                value={loadedBy}
                onChange={(e) => setLoadedBy(e.target.value)}
                className={ui.select}
              >
                <option value="">Select person</option>
                {master.packingTeam
                  .filter((p) => p.active)
                  .map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={ui.label}>Weighbridge Weight (MT) *</label>
              <input
                type="number"
                step="0.001"
                value={weighbridgeWeight}
                onChange={(e) => setWeighbridgeWeight(e.target.value)}
                className={`${ui.input} font-mono`}
              />
            </div>
          </div>

          {selectedPo && (
            <div className="grid gap-2 rounded-2xl border border-teal-200 bg-teal-50/60 p-3 text-xs sm:grid-cols-4">
              <div>
                <div className="text-zinc-500">PO Total</div>
                <div className="font-mono font-bold text-zinc-950">{selectedPo.qty.toFixed(3)} MT</div>
              </div>
              <div>
                <div className="text-zinc-500">Already Supplied</div>
                <div className="font-mono font-bold text-zinc-950">{selectedPo.approved.toFixed(3)} MT</div>
              </div>
              <div>
                <div className="text-zinc-500">Current Balance</div>
                <div className="font-mono font-bold text-zinc-950">{selectedPo.balance.toFixed(3)} MT</div>
              </div>
              <div>
                <div className="text-zinc-500">Balance After Truck</div>
                <div className="font-mono font-bold text-teal-800">
                  {poBalanceAfterTruck !== null
                    ? `${poBalanceAfterTruck.toFixed(3)} MT`
                    : "Select bags"}
                </div>
              </div>
            </div>
          )}

          {/* Live Weight Reconciliation Strip */}
          <div className="grid grid-cols-3 gap-2 rounded-2xl border border-zinc-200 bg-zinc-50 p-3 text-center text-xs">
            <div>
              <span className="text-zinc-500">Bag Sum</span>
              <div className="font-mono font-bold text-zinc-950">
                {packedTotal.toFixed(3)} MT
              </div>
            </div>
            <div>
              <span className="text-zinc-500">Weighbridge</span>
              <div className="font-mono font-bold text-zinc-950">
                {wb.toFixed(3)} MT
              </div>
            </div>
            <div>
              <span className="text-zinc-500">Variance</span>
              <div
                className={`font-mono font-bold ${
                  Math.abs(variancePct) > 0.5
                    ? "text-rose-700"
                    : "text-teal-700"
                }`}
              >
                {diff >= 0 ? "+" : ""}
                {diff.toFixed(3)} MT
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3">
            <label className={ui.label}>Batch Sources</label>
            <div className="flex gap-2">
              <select
                value={batchFilter}
                onChange={(e) => setBatchFilter(e.target.value)}
                className={`${ui.select} min-w-0 flex-1`}
              >
                <option value="">Choose a batch</option>
                {batchNumbers
                  .filter((batchNo) => !batchSources.includes(batchNo))
                  .map((batchNo) => (
                    <option key={batchNo} value={batchNo}>
                      {batchNo}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={!batchFilter}
                onClick={() => {
                  if (!batchFilter || batchSources.includes(batchFilter)) return;
                  setBatchSources((prev) => [...prev, batchFilter]);
                  setBatchFilter("");
                  setSelectedBagIds([]);
                  setSelectionMode("");
                  setError(null);
                }}
                className={ui.btnSecondary}
              >
                Add Batch
              </button>
            </div>

            {batchSourceSummaries.length === 0 ? (
              <p className="mt-2 text-[11px] text-zinc-500">
                Add one or more batches to load this truck.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {batchSourceSummaries.map((summary) => (
                  <div
                    key={summary.batchNo}
                    className="rounded-xl border border-zinc-200 bg-white p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-zinc-950">
                        {summary.batchNo}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setBatchSources((prev) =>
                            prev.filter((batchNo) => batchNo !== summary.batchNo)
                          );
                          setSelectedBagIds((prev) =>
                            prev.filter(
                              (id) =>
                                available.find((bag) => bag.id === id)?.batchNo !==
                                summary.batchNo
                            )
                          );
                          setSelectionMode("");
                        }}
                        className="text-[10px] font-bold text-rose-700"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                      <div>
                        <div className="text-zinc-500">Batch Total</div>
                        <div className="font-mono font-bold text-zinc-950">
                          {summary.totalQty.toFixed(3)} MT
                        </div>
                      </div>
                      <div>
                        <div className="text-zinc-500">Selected</div>
                        <div className="font-mono font-bold text-teal-800">
                          {summary.selectedQty.toFixed(3)} MT
                        </div>
                      </div>
                      <div>
                        <div className="text-zinc-500">Remaining</div>
                        <div className="font-mono font-bold text-amber-800">
                          {summary.remainingQty.toFixed(3)} MT
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={applyFifoSelection}
              className={selectionMode === "FIFO" ? ui.btnTeal : ui.btnPrimary}
            >
              Auto-Pick FIFO
            </button>
            <button
              type="button"
              onClick={enableManualSelection}
              className={
                selectionMode === "MANUAL" ? ui.btnTeal : ui.btnSecondary
              }
            >
              Manual Pick
            </button>
            {selectedBagIds.length > 0 && (
              <button
                type="button"
                onClick={saveDispatch}
                disabled={saving}
                className={ui.btnTeal}
              >
                {saving ? "Saving..." : "Submit Truck"}
              </button>
            )}
          </div>

          {selectionMode === "MANUAL" && (
            <div className="space-y-2 rounded-2xl border border-zinc-200 p-3">
              <div className="text-xs font-bold text-zinc-900">
                Select Bags Manually
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {eligibleForTruck.map((bag) => {
                  const checked = selectedBagIds.includes(bag.id);
                  return (
                    <label
                      key={bag.id}
                      className={`flex items-center gap-2 rounded-xl border p-2.5 text-xs ${
                        checked
                          ? "border-teal-600 bg-teal-50"
                          : "border-zinc-200 bg-white"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setSelectedBagIds((prev) =>
                            e.target.checked
                              ? [...prev, bag.id]
                              : prev.filter((id) => id !== bag.id)
                          );
                        }}
                        className="h-4 w-4 accent-teal-700"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-mono font-bold text-zinc-950">
                          {bag.barcodeNo}
                        </span>
                        <span className="text-[10px] text-zinc-500">
                          {fmtDateGB(bag.packedDate)} • {bag.qty.toFixed(3)} MT
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {selectionMode === "FIFO" && selectedBagIds.length > 0 && (
            <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-3">
              <div className="text-xs font-bold text-teal-900">
                FIFO Bags Selected ({selectedBagIds.length})
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {chosenBags.map((bag) => (
                  <span
                    key={bag.id}
                    className="rounded-lg border border-teal-200 bg-white px-2 py-1 font-mono text-[11px] font-semibold text-zinc-700"
                  >
                    {bag.barcodeNo} • {bag.qty.toFixed(3)} MT
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </SlideDrawer>
    </div>
  );
}
