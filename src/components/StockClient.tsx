"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Boxes,
  Clock,
  FlaskConical,
  ScanLine,
} from "lucide-react";
import { fmtDateGB, type ShelfInfo } from "@/lib/quicklime";
import { BagLabelModal, type LabelBagInfo } from "@/components/BagLabelModal";
import {
  KpiCard,
  PageHeader,
  StatusBadge,
  SurfaceCard,
  ui,
} from "@/components/ui";

interface StockBag {
  id: string;
  barcodeNo: string;
  qrToken: string;
  stockSource: string;
  lot: string;
  packedDate: string;
  manufacturingDate: string;
  kiln: string;
  size: string;
  quality: string;
  qualityApproved: boolean;
  reQcRequired: boolean;
  qty: number;
  location: string;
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
  bags,
  summary,
  initialBucket = "",
}: {
  bags: StockBag[];
  summary: {
    totalAvailable: number;
    totalQty: number;
    pendingQc: number;
    counts: Record<string, number>;
  };
  initialBucket?: string;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(() =>
    normalizeShelfBucket(initialBucket)
  );
  const [scanCode, setScanCode] = useState("");
  const [labelBag, setLabelBag] = useState<LabelBagInfo | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bags.filter((b) => {
      if (!matchesShelfFilter(b.shelf.text, statusFilter)) return false;
      if (
        q &&
        ![b.barcodeNo, b.lot, b.size, b.location, b.quality]
          .join(" ")
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [bags, search, statusFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Logistics & Yard"
        title="Live Inventory & Shelf Life"
        description="Real-time unallocated jumbo bags ordered by FIFO manufacturing date and 45-day aging brackets."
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
          sublabel={summary.pendingQc > 0 ? "Open Lab QC queue →" : "All batches inspected"}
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

      <SurfaceCard
        title="Bag Inventory Ledger"
        action={
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter barcode, lot, size, location..."
            className="min-h-[40px] w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-1.5 text-base outline-none focus:border-teal-600 focus:bg-white sm:min-h-0 sm:w-64 sm:text-xs"
          />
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
                  <div>
                    <div className="font-mono text-sm font-bold text-zinc-950">
                      {b.barcodeNo}
                    </div>
                    <div className="font-mono text-[11px] text-zinc-500">
                      {b.lot} • {fmtDateGB(b.packedDate)}
                    </div>
                  </div>
                  <StatusBadge tone={shelfTone}>
                    <Clock className="mr-1 h-3 w-3" />
                    {b.shelf.text}{" "}
                    {b.shelf.days != null ? `(${b.shelf.days}d)` : ""}
                  </StatusBadge>
                </div>
                <div className="text-zinc-700">
                  {b.size} • <span className="font-mono">{b.qty.toFixed(3)} MT</span>{" "}
                  • {b.location} ({b.kiln})
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-zinc-200/70 pt-2">
                  <StatusBadge tone={b.qualityApproved ? "teal" : "amber"}>
                    {b.qualityApproved
                      ? b.quality
                      : b.reQcRequired
                        ? "Re-QC Pending"
                        : "Pending QC"}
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
                    className="inline-flex min-h-[34px] items-center rounded-xl border border-zinc-200 bg-white px-3 py-1 text-[11px] font-semibold text-zinc-700"
                  >
                    Label
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className={`hidden md:block ${ui.tableWrap}`}>
          <table className="w-full min-w-[1000px] text-left">
            <thead className={ui.thead}>
              <tr>
                <th className={ui.th}>Barcode</th>
                <th className={ui.th}>Lot / Packed</th>
                <th className={ui.th}>Source &amp; Kiln</th>
                <th className={ui.th}>Size &amp; Weight</th>
                <th className={ui.th}>QC Grade</th>
                <th className={ui.th}>Location</th>
                <th className={ui.th}>Shelf Life</th>
                <th className={ui.th}>Label</th>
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
                        {b.stockSource === "OPENING_STOCK" ? "Opening" : "Normal"}
                      </div>
                      <div className="text-[11px] text-zinc-400">{b.kiln}</div>
                    </td>
                    <td className={ui.td}>
                      {b.size} •{" "}
                      <span className="font-mono">{b.qty.toFixed(3)} MT</span>
                    </td>
                    <td className={ui.td}>
                      <StatusBadge
                        tone={b.qualityApproved ? "teal" : "amber"}
                      >
                        {b.qualityApproved
                          ? b.quality
                          : b.reQcRequired
                            ? "Re-QC Pending"
                            : "Pending QC"}
                      </StatusBadge>
                    </td>
                    <td className={ui.td}>{b.location}</td>
                    <td className={ui.td}>
                      <StatusBadge tone={shelfTone}>
                        <Clock className="mr-1 h-3 w-3" />
                        {b.shelf.text}{" "}
                        {b.shelf.days != null ? `(${b.shelf.days}d)` : ""}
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
                        className="rounded-lg border border-zinc-200 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                      >
                        Label
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SurfaceCard>

      <BagLabelModal bag={labelBag} onClose={() => setLabelBag(null)} />
    </div>
  );
}
