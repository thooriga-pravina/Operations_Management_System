"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Barcode,
  Download,
  PackageCheck,
  Plus,
  QrCode,
} from "lucide-react";
import {
  QC_REJECTED_LABEL,
  addDaysToYmd,
  fmtDateGB,
  getBagQcDisplay,
  validBagWeight,
} from "@/lib/quicklime";
import type { MasterSnapshot } from "@/lib/quicklime-server";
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

interface PackingBagRow {
  id: string;
  barcodeNo: string;
  qrToken: string;
  batchNo: string;
  packedDate: string;
  manufacturingDate: string;
  shift: string;
  kiln: string;
  screen: string;
  size: string;
  silo: string;
  qty: number;
  location: string;
  packingLot: string;
  lot: string;
  quality: string;
  qualityApproved: boolean;
  dispatchStatus: string;
}

interface UnusedToken {
  barcodeNo: string;
}

export function PackingClient({
  master,
  initialBags,
  initialUnused,
  today,
}: {
  master: MasterSnapshot;
  initialBags: PackingBagRow[];
  initialUnused: UnusedToken[];
  today: string;
}) {
  const [bags, setBags] = useState<PackingBagRow[]>(initialBags);
  const [unused, setUnused] = useState<UnusedToken[]>(initialUnused);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const defaultPacker =
    master.packingTeam.find((p) => p.id === master.defaultPackingPersonId)
      ?.name ??
    master.packingTeam.find((p) => p.active)?.name ??
    "";

  const [packedDate, setPackedDate] = useState(today);
  const [expiryDate, setExpiryDate] = useState(() =>
    addDaysToYmd(today, master.shelfLife)
  );
  const [expiryCustom, setExpiryCustom] = useState(false);
  const [shift, setShift] = useState(master.shifts[0] ?? "A");
  const [kiln, setKiln] = useState(master.kilns[0] ?? "Kiln 1");
  const [screen, setScreen] = useState(master.screens[0] ?? "Kiln 1 Screen");
  const [size, setSize] = useState(master.sizes[0] ?? "K1 Size 1");
  const [silo, setSilo] = useState(master.silos[0] ?? "Silo 1");
  const [location, setLocation] = useState(
    master.locations[0] ?? "Quicklime Storage Area"
  );
  const [packedBy, setPackedBy] = useState(defaultPacker);
  const [bagCount, setBagCount] = useState(10);
  const [remarks, setRemarks] = useState("");

  const [draftRows, setDraftRows] = useState<
    Array<{ barcodeNo: string; qty: string }>
  >([]);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [labelBag, setLabelBag] = useState<LabelBagInfo | null>(null);

  async function reloadPacking() {
    const res = await fetch("/api/packing");
    if (!res.ok) return;
    const data = (await res.json()) as {
      bags: PackingBagRow[];
      unusedTokens: UnusedToken[];
    };
    setBags(data.bags);
    setUnused(data.unusedTokens);
  }

  function generateRows() {
    setError(null);
    setNotice(null);
    if (
      !packedDate ||
      !shift ||
      !kiln ||
      !screen ||
      !size ||
      !silo ||
      !location ||
      !packedBy
    ) {
      setError("Complete all common packing details, including Packed By.");
      return;
    }
    if (!Number.isInteger(bagCount) || bagCount < 1 || bagCount > 200) {
      setError("Number of bags must be from 1 to 200.");
      return;
    }
    if (unused.length < bagCount) {
      setError(
        `Only ${unused.length} unused pre-printed barcodes are available. Generate more in Barcode Pool first.`
      );
      return;
    }
    setDraftRows(
      unused.slice(0, bagCount).map((t) => ({ barcodeNo: t.barcodeNo, qty: "" }))
    );
  }

  function handleGridKeyDown(
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    col: "barcode" | "weight"
  ) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const nextIdx = e.shiftKey ? rowIdx - 1 : rowIdx + 1;
    const target = document.getElementById(`pack-${col}-${nextIdx}`);
    if (target instanceof HTMLInputElement) {
      target.focus();
      target.select();
    }
  }

  async function saveAllBags() {
    setError(null);
    setNotice(null);
    if (draftRows.length === 0) {
      setError("Generate packing rows first.");
      return;
    }
    if (draftRows.some((r) => !validBagWeight(r.qty))) {
      setError(
        "Every bag row must have a valid weight between 0.600 and 1.400 MT."
      );
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/packing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          common: {
            packedDate,
            expiryDate,
            shift,
            kiln,
            screen,
            size,
            silo,
            location,
            packedBy,
            remarks,
          },
          rows: draftRows,
        }),
      });
      const data = (await res.json()) as {
        batchNo?: string;
        count?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to save packing batch.");
        return;
      }
      try {
        window.localStorage.setItem(
          "limetrace_last_packing",
          JSON.stringify({ shift, kiln, screen, size, silo, location, packedBy })
        );
      } catch {}
      setDraftRows([]);
      setDrawerOpen(false);
      setNotice(
        `Saved ${data.count} bags (${data.batchNo}). Sent to Lab QC queue.`
      );
      await reloadPacking();
    } finally {
      setSaving(false);
    }
  }

  function exportCsv() {
    if (!bags.length) return;
    const headers = [
      "Batch No",
      "Packed Date",
      "Shift",
      "Kiln",
      "Screen",
      "Size",
      "Silo",
      "Qty MT",
      "Location",
      "Lot",
      "Barcode No",
      "Quality",
      "Dispatch",
    ];
    const lines = [
      headers.join(","),
      ...bags.map((b) =>
        [
          b.batchNo,
          b.packedDate,
          b.shift,
          b.kiln,
          b.screen,
          b.size,
          b.silo,
          b.qty.toFixed(3),
          b.location,
          b.lot,
          b.barcodeNo,
          b.quality,
          b.dispatchStatus,
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `packed_bags_${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const filteredBags = bags.filter((b) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [b.barcodeNo, b.batchNo, b.lot, b.packingLot, b.size, b.location]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });

  const enteredCount = draftRows.filter((r) => validBagWeight(r.qty)).length;
  const totalDraftQty = draftRows.reduce(
    (s, r) => s + (validBagWeight(r.qty) ? Number(r.qty) : 0),
    0
  );
  const pendingQcCount = bags.filter(
    (b) => !b.qualityApproved && b.quality !== QC_REJECTED_LABEL
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Production & Lab"
        title="Packed Batches Register"
        description="Log production jumbo bags against serial pre-printed barcodes and route completed batches directly into lab QC."
        actions={
          <>
            <button
              type="button"
              onClick={exportCsv}
              className={ui.btnSecondary}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  const saved = JSON.parse(
                    window.localStorage.getItem("limetrace_last_packing") ||
                      "{}"
                  ) as Partial<Record<string, string>>;
                  if (saved.shift && master.shifts.includes(saved.shift))
                    setShift(saved.shift);
                  if (saved.kiln && master.kilns.includes(saved.kiln))
                    setKiln(saved.kiln);
                  if (saved.screen && master.screens.includes(saved.screen))
                    setScreen(saved.screen);
                  if (saved.size && master.sizes.includes(saved.size))
                    setSize(saved.size);
                  if (saved.silo && master.silos.includes(saved.silo))
                    setSilo(saved.silo);
                  if (
                    saved.location &&
                    master.locations.includes(saved.location)
                  )
                    setLocation(saved.location);
                  if (saved.packedBy) setPackedBy(saved.packedBy);
                } catch {}
                setError(null);
                setDrawerOpen(true);
              }}
              className={ui.btnTeal}
            >
              <Plus className="h-3.5 w-3.5" />
              New Packing Batch
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4">
        <KpiCard
          label="Total Logged Bags"
          value={bags.length}
          tone="zinc"
          icon={<PackageCheck className="h-4 w-4" />}
        />
        <KpiCard
          label="Unused Stickers Ready"
          value={unused.length}
          tone="teal"
          icon={<Barcode className="h-4 w-4" />}
        />
        <KpiCard
          label="Awaiting Lab QC"
          value={pendingQcCount}
          tone={pendingQcCount > 0 ? "amber" : "emerald"}
          icon={<QrCode className="h-4 w-4" />}
        />
      </div>

      <AlertBanner
        type="success"
        message={notice}
        action={
          <Link href="/quality" className={ui.btnTeal}>
            Approve in Lab QC
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />

      <SurfaceCard
        title="Production Bag Ledger"
        subtitle="Filter by barcode, batch code, lot number, size, or storage location"
        action={
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter register..."
            className="min-h-[40px] w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-1.5 text-base outline-none focus:border-teal-600 focus:bg-white sm:min-h-0 sm:w-64 sm:text-xs"
          />
        }
      >
        <div className="space-y-2.5 md:hidden">
          {filteredBags.map((b) => (
            <div
              key={b.id}
              className="space-y-2 rounded-2xl border border-zinc-200/85 bg-zinc-50/50 p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-sm font-bold text-zinc-950">
                    {b.barcodeNo}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {b.batchNo} • {fmtDateGB(b.packedDate)}
                  </div>
                </div>
                {(() => {
                  const qcInfo = getBagQcDisplay(b);
                  return <StatusBadge tone={qcInfo.tone}>{qcInfo.label}</StatusBadge>;
                })()}
              </div>
              <div className="text-xs text-zinc-700">
                {b.size} • <span className="font-mono">{b.qty.toFixed(3)} MT</span>{" "}
                • {b.location}
              </div>
              <div className="text-[11px] text-zinc-500">
                {b.kiln} • Shift {b.shift} • {b.silo}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/70 pt-2">
                <StatusBadge
                  tone={
                    b.dispatchStatus === "DISPATCHED"
                      ? "sky"
                      : b.dispatchStatus === "AVAILABLE"
                        ? "emerald"
                        : "amber"
                  }
                >
                  {b.dispatchStatus}
                </StatusBadge>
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
                  className="inline-flex min-h-[36px] items-center rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-zinc-700"
                >
                  Print Label
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className={`hidden md:block ${ui.tableWrap}`}>
          <table className="w-full min-w-[1100px] text-left">
            <thead className={ui.thead}>
              <tr>
                <th className={ui.th}>Barcode</th>
                <th className={ui.th}>Batch / Mfg</th>
                <th className={ui.th}>Kiln / Shift / Silo</th>
                <th className={ui.th}>Size &amp; Weight</th>
                <th className={ui.th}>Lot Reference</th>
                <th className={ui.th}>Location</th>
                <th className={ui.th}>QC Status</th>
                <th className={ui.th}>Dispatch</th>
                <th className={ui.th}>Label</th>
              </tr>
            </thead>
            <tbody>
              {filteredBags.map((b) => (
                <tr key={b.id} className={ui.tr}>
                  <td className={`${ui.td} font-mono font-bold text-zinc-950`}>
                    {b.barcodeNo}
                  </td>
                  <td className={ui.td}>
                    <div className="font-mono text-xs font-semibold text-zinc-900">
                      {b.batchNo}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {fmtDateGB(b.packedDate)}
                    </div>
                  </td>
                  <td className={ui.td}>
                    <span className="text-xs text-zinc-700">
                      {b.kiln} • Shift {b.shift} • {b.silo}
                    </span>
                  </td>
                  <td className={ui.td}>
                    <div className="text-xs font-medium text-zinc-900">
                      {b.size}
                    </div>
                    <div className="font-mono text-xs text-zinc-500">
                      {b.qty.toFixed(3)} MT
                    </div>
                  </td>
                  <td className={`${ui.td} font-mono text-xs text-zinc-600`}>
                    {b.lot}
                  </td>
                  <td className={ui.td}>{b.location}</td>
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
                  <td className={ui.td}>
                    <StatusBadge
                      tone={
                        b.dispatchStatus === "DISPATCHED"
                          ? "sky"
                          : b.dispatchStatus === "AVAILABLE"
                            ? "emerald"
                            : "amber"
                      }
                    >
                      {b.dispatchStatus}
                    </StatusBadge>
                  </td>
                  <td className={ui.td}>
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
                      className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                    >
                      Print Label
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SurfaceCard>

      <SlideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="New Production Packing Batch"
        subtitle="Unused barcodes auto-assign serially. Press Enter / Shift+Enter to navigate weights quickly."
      >
        <div className="space-y-4">
          <AlertBanner type="error" message={error} />

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={ui.label}>Packed Date</label>
              <input
                type="date"
                value={packedDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setPackedDate(val);
                  if (!expiryCustom && val) {
                    setExpiryDate(addDaysToYmd(val, master.shelfLife));
                  }
                }}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Expiry Date</label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => {
                  setExpiryCustom(true);
                  setExpiryDate(e.target.value);
                }}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Shift</label>
              <select
                value={shift}
                onChange={(e) => setShift(e.target.value)}
                className={ui.select}
              >
                {master.shifts.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Kiln</label>
              <select
                value={kiln}
                onChange={(e) => setKiln(e.target.value)}
                className={ui.select}
              >
                {master.kilns.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Packing Screen</label>
              <select
                value={screen}
                onChange={(e) => setScreen(e.target.value)}
                className={ui.select}
              >
                {master.screens.map((sc) => (
                  <option key={sc}>{sc}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Material Size</label>
              <select
                value={size}
                onChange={(e) => setSize(e.target.value)}
                className={ui.select}
              >
                {master.sizes.map((sz) => (
                  <option key={sz}>{sz}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Packed Silo</label>
              <select
                value={silo}
                onChange={(e) => setSilo(e.target.value)}
                className={ui.select}
              >
                {master.silos.map((sl) => (
                  <option key={sl}>{sl}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Storage Location</label>
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className={ui.select}
              >
                {master.locations.map((loc) => (
                  <option key={loc}>{loc}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Packed By</label>
              <select
                value={packedBy}
                onChange={(e) => setPackedBy(e.target.value)}
                className={ui.select}
              >
                <option value="">Select operator</option>
                {master.packingTeam
                  .filter((p) => p.active)
                  .map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name}
                      {p.employeeId ? ` (${p.employeeId})` : ""}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>
                Bags Count ({unused.length} ready)
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={bagCount}
                onChange={(e) => setBagCount(Number(e.target.value))}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Batch Remarks</label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Optional notes"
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
              Generate {bagCount} Bag Rows
            </button>
            {draftRows.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setDraftRows((prev) =>
                      prev.map((r) => ({ ...r, qty: r.qty || "1.000" }))
                    )
                  }
                  className={ui.btnSecondary}
                >
                  Fill All 1.000 MT
                </button>
                <button
                  type="button"
                  onClick={saveAllBags}
                  disabled={saving}
                  className={ui.btnTeal}
                >
                  {saving ? "Saving..." : `Save Batch (${draftRows.length} bags)`}
                </button>
                <button
                  type="button"
                  onClick={() => setDraftRows([])}
                  className={ui.btnDanger}
                >
                  Clear Rows
                </button>
              </>
            )}
          </div>

          {draftRows.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="grid grid-cols-3 gap-2 rounded-2xl border border-zinc-200 bg-zinc-50 p-3 text-center text-xs">
                <div>
                  <span className="text-zinc-500">Rows</span>
                  <div className="font-mono text-base font-bold text-zinc-950">
                    {draftRows.length}
                  </div>
                </div>
                <div>
                  <span className="text-zinc-500">Valid Weights</span>
                  <div className="font-mono text-base font-bold text-teal-700">
                    {enteredCount} / {draftRows.length}
                  </div>
                </div>
                <div>
                  <span className="text-zinc-500">Total Tonnage</span>
                  <div className="font-mono text-base font-bold text-zinc-950">
                    {totalDraftQty.toFixed(3)} MT
                  </div>
                </div>
              </div>

              <div className={ui.tableWrap}>
                <table className="w-full text-left">
                  <thead className={ui.thead}>
                    <tr>
                      <th className={ui.th}>#</th>
                      <th className={ui.th}>Barcode</th>
                      <th className={ui.th}>Weight (0.600–1.400 MT)</th>
                      <th className={ui.th}>State</th>
                    </tr>
                  </thead>
                  <tbody>
                    {draftRows.map((row, idx) => {
                      const isValid = validBagWeight(row.qty);
                      const isInvalid = row.qty !== "" && !isValid;
                      return (
                        <tr key={idx} className={ui.tr}>
                          <td className={`${ui.td} text-xs text-zinc-400`}>
                            {idx + 1}
                          </td>
                          <td className={ui.td}>
                            <input
                              id={`pack-barcode-${idx}`}
                              type="text"
                              value={row.barcodeNo}
                              onKeyDown={(e) =>
                                handleGridKeyDown(e, idx, "barcode")
                              }
                              onChange={(e) =>
                                setDraftRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx
                                      ? {
                                          ...r,
                                          barcodeNo:
                                            e.target.value.toUpperCase(),
                                        }
                                      : r
                                  )
                                )
                              }
                              className="w-28 rounded-lg border border-zinc-200 px-2.5 py-1 font-mono text-xs"
                            />
                          </td>
                          <td className={ui.td}>
                            <input
                              id={`pack-weight-${idx}`}
                              type="number"
                              step="0.001"
                              min="0.600"
                              max="1.400"
                              value={row.qty}
                              onKeyDown={(e) =>
                                handleGridKeyDown(e, idx, "weight")
                              }
                              onChange={(e) =>
                                setDraftRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, qty: e.target.value } : r
                                  )
                                )
                              }
                              className={`w-28 rounded-lg border px-2.5 py-1 font-mono text-xs ${
                                isValid
                                  ? "border-emerald-500 bg-emerald-50"
                                  : isInvalid
                                    ? "border-rose-500 bg-rose-50"
                                    : "border-zinc-200"
                              }`}
                            />
                          </td>
                          <td className={ui.td}>
                            <StatusBadge
                              tone={
                                isValid
                                  ? "emerald"
                                  : isInvalid
                                    ? "rose"
                                    : "zinc"
                              }
                            >
                              {row.qty === ""
                                ? "Pending"
                                : isValid
                                  ? "Valid"
                                  : "0.600–1.400"}
                            </StatusBadge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </SlideDrawer>

      <BagLabelModal bag={labelBag} onClose={() => setLabelBag(null)} />
    </div>
  );
}
