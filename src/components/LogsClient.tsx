"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Activity, Barcode, EyeOff, QrCode, ShieldCheck } from "lucide-react";
import { PageHeader, StatusBadge, ui } from "@/components/ui";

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

export function LogsClient({ logs }: { logs: ScanLogRow[] }) {
  const [roleFilter, setRoleFilter] = useState<"all" | "public" | "staff">(
    "all"
  );
  const [typeFilter, setTypeFilter] = useState<"all" | "qr" | "barcode">("all");

  const filtered = useMemo(() => {
    return logs.filter((row) => {
      if (roleFilter !== "all" && row.viewerRole !== roleFilter) return false;
      if (typeFilter !== "all" && row.codeType !== typeFilter) return false;
      return true;
    });
  }, [logs, roleFilter, typeFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Security & Audit"
        title="Scan Activity Logs"
        description="Real-time audit ledger separating external customer QR scans from internal plant Code 128 and QR traceability lookups."
        actions={
          <>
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
                      <Link
                        href={`/scanner?code=${encodeURIComponent(row.barcodeNo)}`}
                        className="text-teal-700 hover:underline"
                      >
                        {row.barcodeNo}
                      </Link>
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
