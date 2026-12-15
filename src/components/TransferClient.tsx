"use client";

import { useMemo, useState } from "react";
import { ArrowRightLeft, History } from "lucide-react";
import { fmtDateGB, TRANSFER_REASONS } from "@/lib/quicklime";
import type { MasterSnapshot } from "@/lib/quicklime-server";
import {
  AlertBanner,
  KpiCard,
  PageHeader,
  StatusBadge,
  SurfaceCard,
  ui,
} from "@/components/ui";

interface TransferBag {
  id: string;
  barcodeNo: string;
  lot: string;
  packedDate: string;
  size: string;
  quality: string;
  qualityApproved: boolean;
  qty: number;
  location: string;
}

interface TransferRecord {
  id: string;
  date: string;
  barcodeNo: string;
  lot: string;
  packedDate: string;
  size: string;
  quality: string;
  qty: number;
  fromLocation: string;
  toLocation: string;
  by: string;
  reason: string;
  remarks: string;
}

export function TransferClient({
  master,
  initialBags,
  initialTransfers,
  today,
}: {
  master: MasterSnapshot;
  initialBags: TransferBag[];
  initialTransfers: TransferRecord[];
  today: string;
}) {
  const [bags, setBags] = useState<TransferBag[]>(initialBags);
  const [transfers, setTransfers] =
    useState<TransferRecord[]>(initialTransfers);
  const [tab, setTab] = useState<"move" | "history">("move");

  const defaultBy =
    master.packingTeam.find((p) => p.id === master.defaultPackingPersonId)
      ?.name ??
    master.packingTeam.find((p) => p.active)?.name ??
    "";

  const [date, setDate] = useState(today);
  const [fromLocation, setFromLocation] = useState(master.locations[0] ?? "");
  const [toLocation, setToLocation] = useState(master.locations[1] ?? "");
  const [by, setBy] = useState(defaultBy);
  const [reason, setReason] = useState<string>(TRANSFER_REASONS[0]);
  const [remarks, setRemarks] = useState("");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const visibleBags = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bags
      .filter((b) => (!fromLocation ? true : b.location === fromLocation))
      .filter((b) =>
        !q
          ? true
          : [b.barcodeNo, b.lot, b.size].join(" ").toLowerCase().includes(q)
      );
  }, [bags, fromLocation, search]);

  async function reload() {
    const [stockRes, trRes] = await Promise.all([
      fetch("/api/stock"),
      fetch("/api/transfers"),
    ]);
    if (stockRes.ok) {
      const sData = (await stockRes.json()) as { bags: TransferBag[] };
      setBags(sData.bags);
    }
    if (trRes.ok) {
      const tData = (await trRes.json()) as { transfers: TransferRecord[] };
      setTransfers(tData.transfers);
    }
  }

  async function handleTransfer() {
    setError(null);
    setNotice(null);
    const ids = Array.from(selectedIds);
    const res = await fetch("/api/transfers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date,
        fromLocation,
        toLocation,
        by,
        reason,
        remarks,
        bagIds: ids,
      }),
    });
    const data = (await res.json()) as {
      movedCount?: number;
      error?: string;
    };
    if (!res.ok) {
      setError(data.error || "Transfer failed.");
      return;
    }
    setSelectedIds(new Set());
    setRemarks("");
    setNotice(
      `Transferred ${data.movedCount} bag(s) from ${fromLocation} to ${toLocation}.`
    );
    await reload();
  }

  const chosen = visibleBags.filter((b) => selectedIds.has(b.id));
  const chosenQty = chosen.reduce((s, b) => s + b.qty, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Logistics & Yard"
        title="Inter-Bay Stock Transfers"
        description="Relocate available bags across warehouse zones without altering manufacturing dates or FIFO shelf-life aging."
        actions={
          <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setTab("move")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                tab === "move"
                  ? "bg-zinc-900 text-white"
                  : "text-zinc-600 hover:text-zinc-950"
              }`}
            >
              Execute Transfer
            </button>
            <button
              type="button"
              onClick={() => setTab("history")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                tab === "history"
                  ? "bg-zinc-900 text-white"
                  : "text-zinc-600 hover:text-zinc-950"
              }`}
            >
              Movement History ({transfers.length})
            </button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <KpiCard
          label="Movable Stock Units"
          value={bags.length}
          tone="teal"
          icon={<ArrowRightLeft className="h-4 w-4" />}
        />
        <KpiCard
          label="Completed Movements"
          value={transfers.length}
          tone="zinc"
          icon={<History className="h-4 w-4" />}
        />
      </div>

      <AlertBanner type="error" message={error} />
      <AlertBanner type="success" message={notice} />

      {tab === "move" ? (
        <SurfaceCard
          title="Move Selected Bags"
          subtitle="Choose source bay, destination zone, and select bags to relocate"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className={ui.label}>Transfer Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>From Location</label>
              <select
                value={fromLocation}
                onChange={(e) => {
                  setFromLocation(e.target.value);
                  setSelectedIds(new Set());
                }}
                className={ui.select}
              >
                {master.locations.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>To Location</label>
              <select
                value={toLocation}
                onChange={(e) => setToLocation(e.target.value)}
                className={ui.select}
              >
                {master.locations.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Transferred By</label>
              <select
                value={by}
                onChange={(e) => setBy(e.target.value)}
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
            <div>
              <label className={ui.label}>Reason</label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className={ui.select}
              >
                {TRANSFER_REASONS.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className={ui.label}>Remarks</label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className={ui.input}
              />
            </div>
          </div>

          <div className="my-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter barcode, lot, size..."
                className="min-h-[40px] w-full rounded-xl border border-zinc-200 px-3 py-1.5 text-base outline-none focus:border-teal-600 sm:min-h-0 sm:w-56 sm:text-xs"
              />
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(new Set(visibleBags.map((b) => b.id)))
                }
                className={ui.btnSecondary}
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className={ui.btnSecondary}
              >
                Clear
              </button>
            </div>

            <button
              type="button"
              onClick={handleTransfer}
              className={`${ui.btnTeal} w-full sm:w-auto`}
            >
              Relocate ({chosen.length} bags • {chosenQty.toFixed(3)} MT)
            </button>
          </div>

          <div className="space-y-2 md:hidden">
            {visibleBags.map((b) => (
              <label
                key={b.id}
                className="flex cursor-pointer items-start justify-between gap-2.5 rounded-2xl border border-zinc-200/85 bg-zinc-50/50 p-3.5 text-xs"
              >
                <div className="flex items-start gap-2.5">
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
                  <div>
                    <div className="font-mono font-bold text-zinc-950">
                      {b.barcodeNo}
                    </div>
                    <div className="text-zinc-600">
                      {b.size} • {b.quality} ({b.qty.toFixed(3)} MT)
                    </div>
                    <div className="font-mono text-[11px] text-zinc-400">
                      {b.lot} • {fmtDateGB(b.packedDate)}
                    </div>
                  </div>
                </div>
                <StatusBadge tone="zinc">{b.location}</StatusBadge>
              </label>
            ))}
          </div>

          <div className={`hidden md:block ${ui.tableWrap}`}>
            <table className="w-full min-w-[750px] text-left">
              <thead className={ui.thead}>
                <tr>
                  <th className={ui.th}>Pick</th>
                  <th className={ui.th}>Barcode</th>
                  <th className={ui.th}>Lot / Packed</th>
                  <th className={ui.th}>Spec &amp; Weight</th>
                  <th className={ui.th}>Current Zone</th>
                </tr>
              </thead>
              <tbody>
                {visibleBags.map((b) => (
                  <tr key={b.id} className={ui.tr}>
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
                        className="h-4 w-4 accent-teal-700"
                      />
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
                    <td className={ui.td}>
                      <StatusBadge tone="zinc">{b.location}</StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SurfaceCard>
      ) : (
        <SurfaceCard title="Audit Movement History">
          <div className={ui.tableWrap}>
            <table className="w-full min-w-[900px] text-left">
              <thead className={ui.thead}>
                <tr>
                  <th className={ui.th}>Date</th>
                  <th className={ui.th}>Barcode &amp; Lot</th>
                  <th className={ui.th}>Spec &amp; Weight</th>
                  <th className={ui.th}>Movement</th>
                  <th className={ui.th}>Handled By</th>
                  <th className={ui.th}>Reason</th>
                </tr>
              </thead>
              <tbody>
                {transfers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-xs text-zinc-400"
                    >
                      No transfer movements logged yet.
                    </td>
                  </tr>
                ) : (
                  transfers.map((t) => (
                    <tr key={t.id} className={ui.tr}>
                      <td className={ui.td}>{fmtDateGB(t.date)}</td>
                      <td className={ui.td}>
                        <div className="font-mono font-bold text-zinc-950">
                          {t.barcodeNo}
                        </div>
                        <div className="font-mono text-[11px] text-zinc-400">
                          {t.lot}
                        </div>
                      </td>
                      <td className={ui.td}>
                        {t.size} •{" "}
                        <span className="font-mono">{t.qty.toFixed(3)} MT</span>
                      </td>
                      <td className={ui.td}>
                        <span className="text-zinc-500">{t.fromLocation}</span>{" "}
                        →{" "}
                        <strong className="text-teal-800">{t.toLocation}</strong>
                      </td>
                      <td className={ui.td}>{t.by}</td>
                      <td className={ui.td}>{t.reason}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SurfaceCard>
      )}
    </div>
  );
}
