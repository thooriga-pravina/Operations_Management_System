"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { X } from "lucide-react";

export const ui = {
  input:
    "w-full min-h-[42px] sm:min-h-0 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-base sm:text-sm text-zinc-900 placeholder:text-zinc-400 outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15",
  select:
    "w-full min-h-[42px] sm:min-h-0 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-base sm:text-sm text-zinc-900 outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15",
  label: "mb-1.5 block text-xs font-medium text-zinc-600",
  btnPrimary:
    "inline-flex min-h-[40px] sm:min-h-0 items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 sm:px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-zinc-800 disabled:opacity-50",
  btnTeal:
    "inline-flex min-h-[40px] sm:min-h-0 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3.5 sm:px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-teal-800 disabled:opacity-50",
  btnSecondary:
    "inline-flex min-h-[40px] sm:min-h-0 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 sm:px-3.5 py-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50",
  btnDanger:
    "inline-flex min-h-[40px] sm:min-h-0 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 sm:px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50",
  tableWrap:
    "overflow-x-auto rounded-2xl border border-zinc-200/85 bg-white",
  thead:
    "border-b border-zinc-200/80 bg-zinc-50/90 text-[11px] font-semibold uppercase tracking-wider text-zinc-500",
  th: "px-3.5 py-2.5 text-left whitespace-nowrap",
  td: "px-3.5 py-2.5 text-sm text-zinc-700 align-middle",
  tr: "border-b border-zinc-100 last:border-b-0 transition hover:bg-zinc-50/70",
};

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && (
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-teal-700">
            {eyebrow}
          </div>
        )}
        <h1 className="mt-0.5 text-xl font-bold tracking-tight text-zinc-950 sm:text-2xl">
          {title}
        </h1>
        {description && (
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-zinc-500">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
          {actions}
        </div>
      )}
    </div>
  );
}

export function SurfaceCard({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-zinc-200/85 bg-white p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-5 ${className}`}
    >
      {(title || action) && (
        <div className="mb-3.5 flex flex-col gap-2.5 sm:mb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            {title && (
              <h2 className="text-sm font-semibold text-zinc-950">{title}</h2>
            )}
            {subtitle && (
              <p className="mt-0.5 text-xs text-zinc-500">{subtitle}</p>
            )}
          </div>
          {action && (
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
              {action}
            </div>
          )}
        </div>
      )}
      {children}
    </section>
  );
}

export type BadgeTone = "emerald" | "amber" | "rose" | "sky" | "teal" | "zinc";

const TONE_MAP: Record<BadgeTone, string> = {
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-700",
  amber: "border-amber-200 bg-amber-50 text-amber-800",
  rose: "border-rose-200 bg-rose-50 text-rose-700",
  sky: "border-sky-200 bg-sky-50 text-sky-700",
  teal: "border-teal-200 bg-teal-50 text-teal-800",
  zinc: "border-zinc-200 bg-zinc-100 text-zinc-700",
};

export function StatusBadge({
  tone = "zinc",
  children,
}: {
  tone?: BadgeTone;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${TONE_MAP[tone]}`}
    >
      {children}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  sublabel,
  icon,
  tone = "zinc",
  onClick,
  href,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: ReactNode;
  tone?: "zinc" | "teal" | "emerald" | "amber" | "rose";
  onClick?: () => void;
  href?: string;
}) {
  const accentMap = {
    zinc: "bg-zinc-100 text-zinc-700",
    teal: "bg-teal-50 text-teal-700",
    emerald: "bg-emerald-50 text-emerald-700",
    amber: "bg-amber-50 text-amber-700",
    rose: "bg-rose-50 text-rose-700",
  };
  const interactive = Boolean(onClick || href);
  const cardClass = `block w-full rounded-2xl border border-zinc-200/85 bg-white p-3.5 sm:p-4 text-left shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition ${
    interactive
      ? "cursor-pointer hover:border-teal-300 hover:shadow-sm"
      : ""
  }`;

  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-medium text-zinc-500 sm:text-xs">
          {label}
        </span>
        {icon && (
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${accentMap[tone]}`}
          >
            {icon}
          </span>
        )}
      </div>
      <div className="mt-1.5 font-mono text-xl font-bold tracking-tight text-zinc-950 tabular-nums sm:mt-2 sm:text-2xl">
        {value}
      </div>
      {sublabel && (
        <div className="mt-1 text-[11px] leading-snug text-zinc-500">
          {sublabel}
        </div>
      )}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={cardClass}>
        {body}
      </Link>
    );
  }

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cardClass}>
        {body}
      </button>
    );
  }

  return <div className={cardClass}>{body}</div>;
}

export function ProgressBar({
  pct,
  tone = "teal",
}: {
  pct: number;
  tone?: "teal" | "emerald" | "amber" | "rose";
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  const barTone = {
    teal: "bg-teal-600",
    emerald: "bg-emerald-600",
    amber: "bg-amber-500",
    rose: "bg-rose-600",
  };
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100">
      <div
        className={`h-full rounded-full transition-all duration-300 ${barTone[tone]}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function SlideDrawer({
  open,
  title,
  subtitle,
  onClose,
  children,
  widthClass = "max-w-2xl",
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  widthClass?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-zinc-950/40 backdrop-blur-[1px] print:hidden">
      <div
        className="fixed inset-0"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        className={`relative z-10 flex h-full w-full ${widthClass} flex-col bg-white shadow-2xl`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-zinc-950 sm:text-base">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-zinc-500">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="shrink-0 rounded-xl border border-zinc-200 p-2 text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {children}
        </div>
      </div>
    </div>
  );
}

export function AlertBanner({
  type,
  message,
  action,
}: {
  type: "error" | "success" | "info";
  message: string | null;
  action?: ReactNode;
}) {
  if (!message) return null;
  const styles =
    type === "error"
      ? "border-rose-200 bg-rose-50 text-rose-800"
      : type === "success"
        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
        : "border-teal-200 bg-teal-50 text-teal-800";
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${styles}`}
    >
      <span>{message}</span>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
