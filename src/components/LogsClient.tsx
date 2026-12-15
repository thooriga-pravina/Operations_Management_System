"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Barcode,
  EyeOff,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { KpiCard, PageHeader, StatusBadge, ui } from "@/components/ui";

export interface ScanLogRow {
  id: string;
  barcodeNo: string;
  codeType: string;
  viewerRole: string;
  servedMode: string;
  userName: string | null;
  servedImageLabel: string | null;
  ipHash: string;
  userAgent: string;
  scannedAt: string;
}

export interface ScanLogSummary {
  totalScans: number;
  publicScans: number;
  staffScans: number;
  uniqueBags: number;
}

export function LogsClient({
  logs,
  summary,
}: {
  logs: ScanLogRow[];
  summary?: ScanLogSummary;
}) {
  const [roleFilter, setRoleFilter] = useState<"all" | "public" | "staff">(
    "all"
  );
  const [typeFilter, setTypeFilter] = useState<"all" | "qr" | "barcode">("all");
  const [search, setSearch] = useState("");

  const stats = useMemo(() => {
    if (summary) return summary;
    const bagSet = new Set<string>();
    let publicScans = 0;
    let staffScans = 0;
    for (const row of logs) {
      if (row.barcodeNo) bagSet.add(row.barcodeNo);
      if (row.viewerRole === "public") publicScans += 1;
      else if (row.viewerRole === "staff") staffScans += 1;
    }
    return {
      totalScans: logs.length,
      publicScans,
      staffScans,
      uniqueBags: bagSet.size,
    };
  }, [logs, summary]);

  const publicIpCountByBag = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const row of logs) {
      if (row.viewerRole !== "public" || !row.barcodeNo || !row.ipHash) continue;
      let set = map.get(row.barcodeNo);
      if (!set) {
        set = new Set<string>();
        map.set(row.barcodeNo, set);
      }
      set.add(row.ipHash);
    }
    return new Map(
      Array.from(map.entries()).map(([barcodeNo, set]) => [barcodeNo, set.size])
    );
  }, [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((row) => {
      if (roleFilter !== "all" && row.viewerRole !== roleFilter) return false;
      if (typeFilter !== "all" && row.codeType !== typeFilter) return false;
      if (
        q &&
        ![
          row.barcodeNo,
          row.ipHash,
          row.userName ?? "",
          row.servedImageLabel ?? "",
          row.servedMode,
        ]
          .join(" ")
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [logs, roleFilter, typeFilter, search]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Security & Audit"
        title="Scan Activity Logs"
        description="Real-time audit ledger separating external customer QR scans from internal plant Code 128 and QR traceability lookups."
        actions={
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter barcode or hash..."
                className="w-48 rounded-xl border border-zinc-200 bg-white py-1.5 pr-3 pl-8 text-xs outline-none focus:border-teal-600"
              />
            </div>

            <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-1 text-xs">
              {(
                [
                  ["all", "All Viewers"],
                  ["public", "Customers"],
                  ["staff", "Staff"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setRoleFilter(val)}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    roleFilter === val
                      ? "bg-teal-700 text-white"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-1 text-xs">
              {(
                [
                  ["all", "All Codes"],
                  ["qr", "QR"],
                  ["barcode", "Barcode"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setTypeFilter(val)}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    typeFilter === val
                      ? "bg-zinc-900 text-white"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Logged Scans"
          value={stats.totalScans}
          sublabel="Combined public & internal traces"
          tone="zinc"
          icon={<Activity className="h-4 w-4" />}
        />
        <KpiCard
          label="Customer QR Scans"
          value={stats.publicScans}
          sublabel="Outsider phone camera views"
          tone="amber"
          onClick={() =>
            setRoleFilter((prev) => (prev === "public" ? "all" : "public"))
          }
          icon={<EyeOff className="h-4 w-4" />}
        />
        <KpiCard
          label="Staff Factory Traces"
          value={stats.staffScans}
          sublabel="Authenticated internal scans"
          tone="emerald"
          onClick={() =>
            setRoleFilter((prev) => (prev === "staff" ? "all" : "staff"))
          }
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <KpiCard
          label="Unique Bags Scanned"
          value={stats.uniqueBags}
          sublabel="Distinct tagged bags verified"
          tone="teal"
          icon={<QrCode className="h-4 w-4" />}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center">
          <Activity className="mx-auto h-10 w-10 text-zinc-300" />
          <h2 className="mt-3 text-sm font-semibold text-zinc-900">
            No scan activity recorded
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Scan any customer QR URL or internal barcode to populate audit rows.
          </p>
        </div>
      ) : (
        <div className={ui.tableWrap}>
          <table className="w-full text-left text-xs">
            <thead className={ui.thead}>
              <tr>
                <th className={ui.th}>Timestamp</th>
                <th className={ui.th}>Barcode No.</th>
                <th className={ui.th}>Code Type</th>
                <th className={ui.th}>Role</th>
                <th className={ui.th}>Response Served</th>
                <th className={ui.th}>Client / Hash</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.id} className={ui.tr}>
                  <td className={`${ui.td} whitespace-nowrap text-xs text-zinc-500`}>
                    {new Date(row.scannedAt).toLocaleString()}
                  </td>
                  <td className={`${ui.td} font-mono font-bold text-zinc-950`}>
                    {row.barcodeNo ? (
                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/scanner?code=${encodeURIComponent(row.barcodeNo)}`}
                          className="text-teal-700 hover:underline"
                        >
                          {row.barcodeNo}
                        </Link>
                        {(publicIpCountByBag.get(row.barcodeNo) ?? 0) >= 3 && (
                          <StatusBadge tone="rose">
                            <ShieldAlert className="mr-1 h-3 w-3" />
                            Multi-IP
                          </StatusBadge>
                        )}
                      </div>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className={ui.td}>
                    <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-semibold text-zinc-700">
                      {row.codeType === "qr" ? (
                        <QrCode className="h-3 w-3 text-teal-700" />
                      ) : (
                        <Barcode className="h-3 w-3 text-zinc-600" />
                      )}
                      {row.codeType.toUpperCase()}
                    </span>
                  </td>
                  <td className={ui.td}>
                    {row.viewerRole === "staff" ? (
                      <StatusBadge tone="emerald">
                        <ShieldCheck className="mr-1 h-3 w-3" />
                        Staff
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone="amber">
                        <EyeOff className="mr-1 h-3 w-3" />
                        Outsider
                      </StatusBadge>
                    )}
                  </td>
                  <td className={`${ui.td} text-xs text-zinc-700`}>
                    {row.viewerRole === "staff"
                      ? `Full Traceability (${row.userName || "Staff"})`
                      : `${row.servedMode || "public"}${row.servedImageLabel ? ` • ${row.servedImageLabel}` : ""}`}
                  </td>
                  <td className={`${ui.td} max-w-[220px] truncate font-mono text-[11px] text-zinc-400`}>
                    {row.ipHash ? `#${row.ipHash} • ` : ""}
                    {row.userAgent || "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
