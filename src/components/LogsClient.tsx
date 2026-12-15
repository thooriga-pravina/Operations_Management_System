"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Barcode,
  Bot,
  Calendar,
  EyeOff,
  Loader2,
  MapPin,
  Monitor,
  Package,
  QrCode,
  RotateCcw,
  ScanLine,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tablet,
  X,
} from "lucide-react";
import { fmtDateGB } from "@/lib/quicklime";
import {
  formatGeoLocation,
  parseReadableDevice,
  type ReadableDeviceInfo,
} from "@/lib/scan-request-meta";
import type {
  ScanCodeTypeFilter,
  ScanLogRow,
  ScanLogsResponseData,
  ScanPreset,
  ScanRoleFilter,
} from "@/lib/scan-logs-server";
import { DateRangeCalendarPicker } from "@/components/DateRangeCalendarPicker";
import {
  KpiCard,
  PageHeader,
  StatusBadge,
  SurfaceCard,
  ui,
} from "@/components/ui";

const IST_DATE_TIME_FMT = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
});

function formatScanTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return IST_DATE_TIME_FMT.format(dt);
}

function DeviceIcon({ category }: { category: ReadableDeviceInfo["category"] }) {
  if (category === "mobile") return <Smartphone className="h-3.5 w-3.5 text-zinc-500" />;
  if (category === "tablet") return <Tablet className="h-3.5 w-3.5 text-zinc-500" />;
  if (category === "desktop") return <Monitor className="h-3.5 w-3.5 text-zinc-500" />;
  if (category === "bot") return <Bot className="h-3.5 w-3.5 text-amber-600" />;
  return <Smartphone className="h-3.5 w-3.5 text-zinc-400" />;
}

function ResponseText({ row }: { row: ScanLogRow }) {
  if (row.viewerRole === "staff") {
    return (
      <span>
        Full Traceability{" "}
        <span className="text-zinc-500">({row.userName || "Staff"})</span>
      </span>
    );
  }
  const modeLabel =
    row.servedMode === "image_only"
      ? "Image Only"
      : row.servedMode === "customer_card"
        ? "Product Pass"
        : row.servedMode === "image_and_card"
          ? "Image + Pass"
          : row.servedMode || "public";
  return (
    <span>
      {modeLabel}
      {row.servedImageLabel ? (
        <span className="text-zinc-500"> &bull; {row.servedImageLabel}</span>
      ) : null}
    </span>
  );
}

function RoleBadge({ role }: { role: string }) {
  if (role === "staff") {
    return (
      <StatusBadge tone="emerald">
        <ShieldCheck className="mr-1 h-3 w-3" />
        Staff
      </StatusBadge>
    );
  }
  return (
    <StatusBadge tone="amber">
      <EyeOff className="mr-1 h-3 w-3" />
      Outsider
    </StatusBadge>
  );
}

function CodeTypeBadge({ codeType }: { codeType: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-semibold text-zinc-700">
      {codeType === "qr" ? (
        <QrCode className="h-3 w-3 text-teal-700" />
      ) : (
        <Barcode className="h-3 w-3 text-zinc-600" />
      )}
      {codeType.toUpperCase()}
    </span>
  );
}

interface FilterDraft {
  bag: string;
  scanPreset: ScanPreset;
  scanFrom: string;
  scanTo: string;
  packedFrom: string;
  packedTo: string;
  role: ScanRoleFilter;
  codeType: ScanCodeTypeFilter;
  q: string;
}

function buildSearchParams(filters: FilterDraft): URLSearchParams {
  const sp = new URLSearchParams();
  if (filters.bag) sp.set("bag", filters.bag);
  if (filters.scanPreset === "range" && filters.scanFrom && filters.scanTo) {
    sp.set("scanPreset", "range");
    sp.set("scanFrom", filters.scanFrom);
    sp.set("scanTo", filters.scanTo);
  } else if (filters.scanPreset === "date" && filters.scanFrom) {
    sp.set("scanPreset", "date");
    sp.set("scanDate", filters.scanFrom);
  } else if (filters.scanPreset !== "all") {
    sp.set("scanPreset", filters.scanPreset);
  }
  if (filters.packedFrom && filters.packedTo) {
    if (filters.packedFrom === filters.packedTo) {
      sp.set("packedDate", filters.packedFrom);
    } else {
      sp.set("packedFrom", filters.packedFrom);
      sp.set("packedTo", filters.packedTo);
    }
  }
  if (filters.role !== "all") sp.set("role", filters.role);
  if (filters.codeType !== "all") sp.set("codeType", filters.codeType);
  if (filters.q.trim()) sp.set("q", filters.q.trim());
  return sp;
}

export function LogsClient({
  initialData,
}: {
  initialData: ScanLogsResponseData;
}) {
  const [data, setData] = useState<ScanLogsResponseData>(initialData);
  const [filters, setFilters] = useState<FilterDraft>({
    bag: initialData.appliedFilters.bag,
    scanPreset: initialData.appliedFilters.scanPreset,
    scanFrom: initialData.appliedFilters.scanFrom,
    scanTo: initialData.appliedFilters.scanTo,
    packedFrom: initialData.appliedFilters.packedFrom,
    packedTo: initialData.appliedFilters.packedTo,
    role: initialData.appliedFilters.role,
    codeType: initialData.appliedFilters.codeType,
    q: initialData.appliedFilters.q,
  });
  const [searchInput, setSearchInput] = useState(initialData.appliedFilters.q);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(false);

  const multiIpSet = useMemo(
    () => new Set(data.multiIpBarcodes),
    [data.multiIpBarcodes]
  );

  const fetchLogs = useCallback(async (nextFilters: FilterDraft) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError("");

    const sp = buildSearchParams(nextFilters);
    const urlQuery = sp.toString();
    const nextHref = urlQuery ? `/logs?${urlQuery}` : "/logs";
    window.history.replaceState(null, "", nextHref);

    sp.set("tzOffset", String(initialData.appliedFilters.tzOffset));

    try {
      const res = await fetch(`/api/logs?${sp.toString()}`, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(`Unable to load scan logs (${res.status})`);
      }
      const json = (await res.json()) as ScanLogsResponseData;
      setData(json);
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      setError(
        err instanceof Error ? err.message : "Failed to load scan logs"
      );
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [initialData.appliedFilters.tzOffset]);

  const applyFilterPatch = useCallback(
    (patch: Partial<FilterDraft>) => {
      const next: FilterDraft = { ...filters, ...patch };
      setFilters(next);
      void fetchLogs(next);
    },
    [filters, fetchLogs]
  );

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      const trimmed = searchInput.trim();
      if (trimmed === filters.q) return;
      const next: FilterDraft = { ...filters, q: trimmed };
      setFilters(next);
      void fetchLogs(next);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchInput, filters, fetchLogs]);

  const hasActiveFilters = Boolean(
    filters.bag ||
      filters.scanPreset !== "all" ||
      filters.packedFrom ||
      filters.role !== "all" ||
      filters.codeType !== "all" ||
      filters.q
  );

  const resetAllFilters = () => {
    const clean: FilterDraft = {
      bag: "",
      scanPreset: "all",
      scanFrom: "",
      scanTo: "",
      packedFrom: "",
      packedTo: "",
      role: "all",
      codeType: "all",
      q: "",
    };
    setSearchInput("");
    setFilters(clean);
    void fetchLogs(clean);
  };

  const filterSummaryText = useMemo(() => {
    const parts: string[] = [];
    if (filters.bag) parts.push(`Bag ${filters.bag}`);
    if (filters.scanPreset === "today") {
      parts.push(`Scanned Today (${fmtDateGB(data.summary.todayDate)})`);
    } else if (filters.scanPreset === "yesterday") {
      parts.push("Scanned Yesterday");
    } else if (filters.scanPreset === "7d") {
      parts.push("Scanned in Last 7 Days");
    } else if (filters.scanPreset === "range" && filters.scanFrom && filters.scanTo) {
      parts.push(
        `Scanned ${fmtDateGB(filters.scanFrom)} – ${fmtDateGB(filters.scanTo)}`
      );
    } else if (filters.scanPreset === "date" && filters.scanFrom) {
      parts.push(`Scanned on ${fmtDateGB(filters.scanFrom)}`);
    } else {
      parts.push("All Scan Dates");
    }

    if (filters.packedFrom) {
      if (filters.packedTo && filters.packedTo !== filters.packedFrom) {
        parts.push(
          `Bags Packed ${fmtDateGB(filters.packedFrom)} – ${fmtDateGB(filters.packedTo)}`
        );
      } else {
        parts.push(`Bags Packed on ${fmtDateGB(filters.packedFrom)}`);
      }
    }
    if (filters.role !== "all") {
      parts.push(filters.role === "public" ? "Customers Only" : "Staff Only");
    }
    if (filters.codeType !== "all") {
      parts.push(`${filters.codeType.toUpperCase()} Only`);
    }
    return parts.join(" • ");
  }, [filters, data.summary.todayDate]);

  const { summary, logs, bagContext } = data;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Security & Audit"
        title={
          bagContext
            ? `Scan Activity Logs — Bag ${bagContext.barcodeNo}`
            : "Scan Activity Logs"
        }
        description="Inspect every customer QR and staff barcode scan with device, city/country location, Scan Date calendar, and Bag Packed Date filter."
        actions={
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    applyFilterPatch({ q: searchInput.trim() });
                  }
                }}
                placeholder="Search bag, city, #hash, device..."
                className="min-h-[40px] w-full rounded-xl border border-zinc-200 bg-white py-1.5 pr-8 pl-8 text-base outline-none focus:border-teal-600 sm:min-h-0 sm:text-xs"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("");
                    applyFilterPatch({ q: "" });
                  }}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-zinc-400 hover:text-zinc-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {loading && (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-teal-700" />
            )}
          </div>
        }
      />

      {bagContext && (
        <div
          className={`rounded-2xl border p-4 sm:p-5 ${
            bagContext.alertReason
              ? "border-rose-200 bg-rose-50/75"
              : "border-teal-200 bg-teal-50/60"
          }`}
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-mono text-base font-bold text-zinc-950">
                  Bag {bagContext.barcodeNo} — Scan Detail
                </h2>
                {bagContext.alertReason ? (
                  <StatusBadge tone="rose">
                    <ShieldAlert className="mr-1 h-3 w-3" />
                    {bagContext.alertReason}
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="emerald">
                    {bagContext.totalAllTime} total scan(s)
                  </StatusBadge>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
                {bagContext.packedDate && (
                  <span>
                    Packed{" "}
                    <strong className="text-zinc-900">
                      {fmtDateGB(bagContext.packedDate)}
                    </strong>
                  </span>
                )}
                {bagContext.lot && (
                  <span className="font-mono">Lot {bagContext.lot}</span>
                )}
                {bagContext.location && <span>{bagContext.location}</span>}
                {bagContext.quality && <span>{bagContext.quality}</span>}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  href={`/scanner?code=${encodeURIComponent(bagContext.barcodeNo)}`}
                  className={ui.btnTeal}
                >
                  <ScanLine className="h-3.5 w-3.5" />
                  Open Bag in Dual Scanner
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => applyFilterPatch({ bag: "" })}
                  className={ui.btnSecondary}
                >
                  <X className="h-3.5 w-3.5" />
                  All Bags
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl border border-zinc-200/80 bg-white px-3 py-2">
                <div className="font-mono text-lg font-bold text-amber-800">
                  {bagContext.publicAllTime}
                </div>
                <div className="text-[11px] text-zinc-500">Customer QR</div>
              </div>
              <div className="rounded-xl border border-zinc-200/80 bg-white px-3 py-2">
                <div className="font-mono text-lg font-bold text-emerald-700">
                  {bagContext.staffAllTime}
                </div>
                <div className="text-[11px] text-zinc-500">Staff Traces</div>
              </div>
              <div className="rounded-xl border border-zinc-200/80 bg-white px-3 py-2">
                <div className="font-mono text-lg font-bold text-zinc-950">
                  {bagContext.uniquePublicIpsAllTime}
                </div>
                <div className="text-[11px] text-zinc-500">Unique IPs</div>
              </div>
              <div className="rounded-xl border border-zinc-200/80 bg-white px-3 py-2">
                <div className="text-xs font-bold text-zinc-950">
                  {bagContext.latestScannedAt
                    ? formatScanTimestamp(bagContext.latestScannedAt)
                    : "-"}
                </div>
                <div className="text-[11px] text-zinc-500">Latest Scan</div>
              </div>
            </div>
          </div>
        </div>
      )}

      <SurfaceCard>
        <div className="space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700">
                <Calendar className="h-3.5 w-3.5 text-teal-700" />
                Scan Date:
              </span>
              <div className="inline-flex flex-wrap rounded-xl border border-zinc-200 bg-zinc-50/70 p-1 text-xs">
                {(
                  [
                    ["today", `Today (${summary.todayTotal})`],
                    ["yesterday", "Yesterday"],
                    ["7d", "7 Days"],
                    ["all", "All Dates"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() =>
                      applyFilterPatch({
                        scanPreset: val,
                        scanFrom: "",
                        scanTo: "",
                      })
                    }
                    className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                      filters.scanPreset === val
                        ? "bg-teal-700 text-white shadow-2xs"
                        : "text-zinc-600 hover:text-zinc-950"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <DateRangeCalendarPicker
                from={filters.scanFrom}
                to={filters.scanTo}
                active={
                  filters.scanPreset === "date" ||
                  filters.scanPreset === "range"
                }
                todayYmd={summary.todayDate}
                placeholder="Calendar Range"
                align="left"
                onApplyRange={(from, to) =>
                  applyFilterPatch({
                    scanPreset: from === to ? "date" : "range",
                    scanFrom: from,
                    scanTo: to,
                  })
                }
                onClear={() =>
                  applyFilterPatch({
                    scanPreset: "all",
                    scanFrom: "",
                    scanTo: "",
                  })
                }
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700">
                <Package className="h-3.5 w-3.5 text-teal-700" />
                Bag Packed Date:
              </span>
              <DateRangeCalendarPicker
                from={filters.packedFrom}
                to={filters.packedTo}
                active={Boolean(filters.packedFrom)}
                todayYmd={summary.todayDate}
                placeholder="Pick Packed Date / Range"
                align="right"
                onApplyRange={(from, to) =>
                  applyFilterPatch({
                    packedFrom: from,
                    packedTo: to,
                  })
                }
                onClear={() =>
                  applyFilterPatch({
                    packedFrom: "",
                    packedTo: "",
                  })
                }
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3">
            <div className="flex flex-wrap items-center gap-2">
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
                    onClick={() => applyFilterPatch({ role: val })}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                      filters.role === val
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
                    onClick={() => applyFilterPatch({ codeType: val })}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                      filters.codeType === val
                        ? "bg-zinc-900 text-white"
                        : "text-zinc-600 hover:text-zinc-950"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              <span>{filterSummaryText}</span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>
      </SurfaceCard>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <KpiCard
          label={`Scans Today (${fmtDateGB(summary.todayDate)})`}
          value={summary.todayTotal}
          sublabel={`${summary.todayPublic} customer QR • ${summary.todayStaff} staff`}
          tone="teal"
          onClick={() =>
            applyFilterPatch({
              scanPreset: filters.scanPreset === "today" ? "all" : "today",
              scanFrom: "",
              scanTo: "",
            })
          }
          icon={<Calendar className="h-4 w-4" />}
        />
        <KpiCard
          label="Matching Scans"
          value={summary.totalScans}
          sublabel={
            summary.totalScans > logs.length
              ? `Showing newest ${logs.length} of ${summary.totalScans}`
              : `${summary.uniqueBags} unique bag(s)`
          }
          tone="zinc"
          icon={<Activity className="h-4 w-4" />}
        />
        <KpiCard
          label="Customer QR Scans"
          value={summary.publicScans}
          sublabel={`${summary.uniquePublicIps} unique client IP(s)`}
          tone="amber"
          onClick={() =>
            applyFilterPatch({
              role: filters.role === "public" ? "all" : "public",
            })
          }
          icon={<EyeOff className="h-4 w-4" />}
        />
        <KpiCard
          label="Staff Factory Traces"
          value={summary.staffScans}
          sublabel="Click to toggle Staff filter"
          tone="emerald"
          onClick={() =>
            applyFilterPatch({
              role: filters.role === "staff" ? "all" : "staff",
            })
          }
          icon={<ShieldCheck className="h-4 w-4" />}
        />
      </div>

      {logs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center">
          <Activity className="mx-auto h-10 w-10 text-zinc-300" />
          <h2 className="mt-3 text-sm font-semibold text-zinc-900">
            No matching scan activity
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Try clearing a date filter or scan any customer QR / plant barcode to populate audit rows.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className={`mt-4 ${ui.btnSecondary}`}
            >
              Show All Scan Logs
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="space-y-2.5 md:hidden">
            {logs.map((row) => {
              const device = parseReadableDevice(row.userAgent);
              const geo = formatGeoLocation(
                row.geoCity,
                row.geoRegion,
                row.geoCountry
              );
              const isMultiIp = row.barcodeNo && multiIpSet.has(row.barcodeNo);

              return (
                <div
                  key={row.id}
                  className="space-y-2 rounded-2xl border border-zinc-200/85 bg-white p-3.5 text-xs shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {row.barcodeNo ? (
                        <button
                          type="button"
                          onClick={() =>
                            applyFilterPatch({ bag: row.barcodeNo })
                          }
                          className="font-mono text-sm font-bold text-teal-700 hover:underline"
                        >
                          {row.barcodeNo}
                        </button>
                      ) : (
                        <span className="font-mono font-bold text-zinc-400">
                          -
                        </span>
                      )}
                      <CodeTypeBadge codeType={row.codeType} />
                      {isMultiIp && (
                        <StatusBadge tone="rose">
                          <ShieldAlert className="mr-1 h-3 w-3" />
                          Multi-IP
                        </StatusBadge>
                      )}
                    </div>
                    <RoleBadge role={row.viewerRole} />
                  </div>

                  <div className="text-zinc-800">
                    <ResponseText row={row} />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-500">
                    <span className="inline-flex items-center gap-1">
                      <DeviceIcon category={device.category} />
                      {device.label}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-zinc-400" />
                      {geo.label}
                    </span>
                    {row.bagPackedDate && (
                      <button
                        type="button"
                        onClick={() =>
                          applyFilterPatch({
                            packedFrom: row.bagPackedDate || "",
                            packedTo: row.bagPackedDate || "",
                          })
                        }
                        className="font-medium text-teal-700 hover:underline"
                      >
                        Packed {fmtDateGB(row.bagPackedDate)}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-zinc-100 pt-1.5 font-mono text-[10px] text-zinc-400">
                    <span>{formatScanTimestamp(row.scannedAt)}</span>
                    {row.ipHash && <span>#{row.ipHash}</span>}
                  </div>
                </div>
              );
            })}
          </div>

          <div className={`hidden md:block ${ui.tableWrap}`}>
            <table className="w-full text-left text-xs">
              <thead className={ui.thead}>
                <tr>
                  <th className={ui.th}>Scan Time</th>
                  <th className={ui.th}>Bag &amp; Packed Date</th>
                  <th className={ui.th}>Code &amp; Role</th>
                  <th className={ui.th}>Response Served</th>
                  <th className={ui.th}>Device</th>
                  <th className={ui.th}>Location &amp; Client Hash</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((row) => {
                  const device = parseReadableDevice(row.userAgent);
                  const geo = formatGeoLocation(
                    row.geoCity,
                    row.geoRegion,
                    row.geoCountry
                  );
                  const isMultiIp = row.barcodeNo && multiIpSet.has(row.barcodeNo);

                  return (
                    <tr key={row.id} className={ui.tr}>
                      <td className={`${ui.td} whitespace-nowrap text-xs text-zinc-500`}>
                        {formatScanTimestamp(row.scannedAt)}
                      </td>
                      <td className={ui.td}>
                        {row.barcodeNo ? (
                          <div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  applyFilterPatch({ bag: row.barcodeNo })
                                }
                                title="Filter scan logs for this bag"
                                className="font-mono font-bold text-teal-700 hover:underline"
                              >
                                {row.barcodeNo}
                              </button>
                              <Link
                                href={`/scanner?code=${encodeURIComponent(row.barcodeNo)}`}
                                title="Open in Dual Scanner"
                                className="text-zinc-400 hover:text-teal-700"
                              >
                                <ScanLine className="h-3 w-3" />
                              </Link>
                              {isMultiIp && (
                                <StatusBadge tone="rose">
                                  <ShieldAlert className="mr-1 h-3 w-3" />
                                  Multi-IP
                                </StatusBadge>
                              )}
                            </div>
                            {row.bagPackedDate && (
                              <button
                                type="button"
                                onClick={() =>
                                  applyFilterPatch({
                                    packedFrom: row.bagPackedDate || "",
                                    packedTo: row.bagPackedDate || "",
                                  })
                                }
                                title="Filter scans for bags packed on this date"
                                className="mt-0.5 text-[11px] text-zinc-500 hover:text-teal-700 hover:underline"
                              >
                                Packed {fmtDateGB(row.bagPackedDate)}
                              </button>
                            )}
                          </div>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className={ui.td}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <CodeTypeBadge codeType={row.codeType} />
                          <RoleBadge role={row.viewerRole} />
                        </div>
                      </td>
                      <td className={`${ui.td} text-xs text-zinc-800`}>
                        <ResponseText row={row} />
                      </td>
                      <td
                        className={`${ui.td} whitespace-nowrap text-xs text-zinc-700`}
                        title={row.userAgent || undefined}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <DeviceIcon category={device.category} />
                          <span>{device.label}</span>
                        </span>
                      </td>
                      <td
                        className={`${ui.td} whitespace-nowrap text-xs text-zinc-600`}
                        title={geo.detail || undefined}
                      >
                        <div className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                          <span>{geo.label}</span>
                          {row.ipHash && (
                            <span className="font-mono text-[11px] text-zinc-400">
                              &bull; #{row.ipHash}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
