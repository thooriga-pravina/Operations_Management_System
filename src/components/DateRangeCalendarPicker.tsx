"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const FULL_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseYmdParts(ymd: string): { year: number; month: number; day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return null;
  return { year: y, month: m - 1, day: d };
}

function formatShortYmd(ymd: string, withYear = false): string {
  const parts = parseYmdParts(ymd);
  if (!parts) return ymd;
  const mon = SHORT_MONTHS[parts.month] ?? "";
  return withYear
    ? `${pad2(parts.day)} ${mon} ${parts.year}`
    : `${pad2(parts.day)} ${mon}`;
}

function countInclusiveDays(fromYmd: string, toYmd: string): number {
  const start = Date.parse(`${fromYmd}T00:00:00.000Z`);
  const end = Date.parse(`${toYmd}T00:00:00.000Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 1;
  return Math.max(1, Math.round(Math.abs(end - start) / 86_400_000) + 1);
}

export interface DateRangeCalendarPickerProps {
  from: string;
  to: string;
  active?: boolean;
  todayYmd: string;
  placeholder?: string;
  align?: "left" | "right";
  onApplyRange: (from: string, to: string) => void;
  onClear: () => void;
}

export function DateRangeCalendarPicker({
  from,
  to,
  active = false,
  todayYmd,
  placeholder = "Pick Date / Range",
  align = "left",
  onApplyRange,
  onClear,
}: DateRangeCalendarPickerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);

  const anchorParts =
    parseYmdParts(to || from || todayYmd) ??
    parseYmdParts(todayYmd) ?? { year: 2026, month: 11, day: 15 };

  const [viewYear, setViewYear] = useState(anchorParts.year);
  const [viewMonth, setViewMonth] = useState(anchorParts.month);
  const [pendingStart, setPendingStart] = useState<string | null>(null);
  const [hoverYmd, setHoverYmd] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setPendingStart(null);
        setHoverYmd(null);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setPendingStart(null);
        setHoverYmd(null);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  const toggleOpen = () => {
    if (!open) {
      const nextParts =
        parseYmdParts(to || from || todayYmd) ??
        parseYmdParts(todayYmd) ?? { year: 2026, month: 11, day: 15 };
      setViewYear(nextParts.year);
      setViewMonth(nextParts.month);
      setPendingStart(null);
      setHoverYmd(null);
    }
    setOpen((prev) => !prev);
  };

  const shiftMonth = (delta: number) => {
    const dt = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(dt.getUTCFullYear());
    setViewMonth(dt.getUTCMonth());
  };

  const jumpToCurrentMonth = () => {
    const todayParts = parseYmdParts(todayYmd);
    if (!todayParts) return;
    setViewYear(todayParts.year);
    setViewMonth(todayParts.month);
  };

  const cells = useMemo(() => {
    const daysInMonth = new Date(
      Date.UTC(viewYear, viewMonth + 1, 0)
    ).getUTCDate();
    const firstWeekday = new Date(
      Date.UTC(viewYear, viewMonth, 1)
    ).getUTCDay();

    const list: Array<{ ymd: string; day: number } | null> = [];
    for (let i = 0; i < firstWeekday; i++) list.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      list.push({
        ymd: `${viewYear}-${pad2(viewMonth + 1)}-${pad2(d)}`,
        day: d,
      });
    }
    return list;
  }, [viewYear, viewMonth]);

  const [previewFrom, previewTo] = useMemo(() => {
    if (pendingStart) {
      if (hoverYmd) {
        return pendingStart <= hoverYmd
          ? [pendingStart, hoverYmd]
          : [hoverYmd, pendingStart];
      }
      return [pendingStart, pendingStart];
    }
    if (active && from) {
      const end = to || from;
      return from <= end ? [from, end] : [end, from];
    }
    return ["", ""];
  }, [pendingStart, hoverYmd, active, from, to]);

  const handleDayClick = (clickedYmd: string) => {
    if (!pendingStart) {
      setPendingStart(clickedYmd);
      setHoverYmd(clickedYmd);
      return;
    }

    const [startYmd, endYmd] =
      pendingStart <= clickedYmd
        ? [pendingStart, clickedYmd]
        : [clickedYmd, pendingStart];

    setPendingStart(null);
    setHoverYmd(null);
    setOpen(false);
    onApplyRange(startYmd, endYmd);
  };

  const buttonText = useMemo(() => {
    if (!active || !from) return placeholder;
    const end = to || from;
    if (from === end) return formatShortYmd(from, true);
    const sameYear = from.slice(0, 4) === end.slice(0, 4);
    const days = countInclusiveDays(from, end);
    return `${formatShortYmd(from, !sameYear)} – ${formatShortYmd(end, true)} (${days}d)`;
  }, [active, from, to, placeholder]);

  return (
    <div ref={rootRef} className="relative inline-flex items-center gap-1">
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={open}
        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
          active && from
            ? "border-teal-600 bg-teal-50 text-teal-900 shadow-2xs"
            : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
        }`}
      >
        <Calendar
          className={`h-3.5 w-3.5 shrink-0 ${
            active && from ? "text-teal-700" : "text-zinc-400"
          }`}
        />
        <span className="whitespace-nowrap">{buttonText}</span>
      </button>

      {active && from && (
        <button
          type="button"
          onClick={() => {
            setPendingStart(null);
            setHoverYmd(null);
            setOpen(false);
            onClear();
          }}
          title="Clear date filter"
          aria-label="Clear date filter"
          className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}

      {open && (
        <>
          <div
            className="fixed inset-0 z-40 bg-zinc-950/25 sm:hidden"
            onClick={() => {
              setOpen(false);
              setPendingStart(null);
              setHoverYmd(null);
            }}
          />
          <div
            role="dialog"
            aria-label="Select date or multi-day range"
            className={`fixed inset-x-3 top-1/2 z-50 -translate-y-1/2 rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xl sm:absolute sm:inset-x-auto sm:top-full sm:mt-2 sm:w-[310px] sm:translate-y-0 ${
              align === "right" ? "sm:right-0" : "sm:left-0"
            }`}
          >
            <div
              className={`mb-3 rounded-xl border px-2.5 py-2 text-[11px] font-medium ${
                pendingStart
                  ? "border-teal-200 bg-teal-50 text-teal-900"
                  : "border-zinc-200/80 bg-zinc-50 text-zinc-600"
              }`}
            >
              {pendingStart ? (
                <span>
                  Start:{" "}
                  <strong className="font-semibold">
                    {formatShortYmd(pendingStart, true)}
                  </strong>{" "}
                  &rarr; Now click <strong>End Date</strong> (or same day for 1 day)
                </span>
              ) : (
                <span>
                  Click <strong>Start Date</strong>, then click{" "}
                  <strong>End Date</strong> for multiple days.
                </span>
              )}
            </div>

            <div className="mb-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="rounded-lg border border-zinc-200 p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={jumpToCurrentMonth}
                title="Jump to current month"
                className="text-xs font-bold text-zinc-950 hover:text-teal-700"
              >
                {FULL_MONTHS[viewMonth]} {viewYear}
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="rounded-lg border border-zinc-200 p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 text-center text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              {WEEKDAYS.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>

            <div
              className="mt-1 grid grid-cols-7 gap-y-1"
              onMouseLeave={() => {
                if (pendingStart) setHoverYmd(null);
              }}
            >
              {cells.map((cell, idx) => {
                if (!cell) {
                  return <div key={`empty-${idx}`} className="h-9" />;
                }

                const isStart = Boolean(previewFrom && cell.ymd === previewFrom);
                const isEnd = Boolean(previewTo && cell.ymd === previewTo);
                const isBetween = Boolean(
                  previewFrom &&
                    previewTo &&
                    cell.ymd > previewFrom &&
                    cell.ymd < previewTo
                );
                const isToday = cell.ymd === todayYmd;

                let cellStyle =
                  "text-zinc-700 hover:bg-zinc-100 rounded-lg";
                if (isStart && isEnd) {
                  cellStyle =
                    "bg-teal-700 text-white font-bold rounded-lg shadow-xs";
                } else if (isStart) {
                  cellStyle =
                    "bg-teal-700 text-white font-bold rounded-l-lg rounded-r-none shadow-xs";
                } else if (isEnd) {
                  cellStyle =
                    "bg-teal-700 text-white font-bold rounded-r-lg rounded-l-none shadow-xs";
                } else if (isBetween) {
                  cellStyle =
                    "bg-teal-100/85 text-teal-950 font-semibold rounded-none hover:bg-teal-200/70";
                }

                return (
                  <button
                    key={cell.ymd}
                    type="button"
                    onMouseEnter={() => {
                      if (pendingStart) setHoverYmd(cell.ymd);
                    }}
                    onClick={() => handleDayClick(cell.ymd)}
                    aria-label={cell.ymd}
                    aria-pressed={isStart || isEnd || isBetween}
                    className={`flex h-9 w-full items-center justify-center text-xs transition ${cellStyle} ${
                      isToday && !isStart && !isEnd
                        ? "ring-1 ring-inset ring-teal-600/60"
                        : ""
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-2.5 text-[11px]">
              {pendingStart ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const single = pendingStart;
                      setPendingStart(null);
                      setHoverYmd(null);
                      setOpen(false);
                      onApplyRange(single, single);
                    }}
                    className="rounded-lg bg-teal-50 px-2.5 py-1.5 font-semibold text-teal-800 hover:bg-teal-100"
                  >
                    Use {formatShortYmd(pendingStart)} only
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingStart(null);
                      setHoverYmd(null);
                    }}
                    className="rounded-lg px-2 py-1 font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                  >
                    Restart
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingStart(null);
                      setHoverYmd(null);
                      setOpen(false);
                      onApplyRange(todayYmd, todayYmd);
                    }}
                    className="rounded-lg px-2 py-1 font-semibold text-teal-700 hover:bg-teal-50"
                  >
                    Today ({formatShortYmd(todayYmd)})
                  </button>
                  <div className="flex items-center gap-1">
                    {active && from && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onClear();
                        }}
                        className="rounded-lg px-2 py-1 font-medium text-rose-600 hover:bg-rose-50"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      className="rounded-lg px-2 py-1 font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                    >
                      Close
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
