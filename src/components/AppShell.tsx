"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowRightLeft,
  Barcode,
  Boxes,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  DatabaseBackup,
  FileSpreadsheet,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageCheck,
  QrCode,
  RotateCcw,
  ScanLine,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Truck,
  X,
} from "lucide-react";

interface AppShellProps {
  user: {
    name: string;
    email: string;
    role: string;
  };
  children: React.ReactNode;
}

type UiMode = "simple" | "full";
const UI_MODE_KEY = "limetrace_ui_mode";
const UI_MODE_EVENT = "limetrace-ui-mode";

function subscribeUiMode(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(UI_MODE_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(UI_MODE_EVENT, cb);
  };
}

function readUiModeSnapshot(): UiMode {
  if (typeof window === "undefined") return "simple";
  return window.localStorage.getItem(UI_MODE_KEY) === "full"
    ? "full"
    : "simple";
}

function setStoredUiMode(next: UiMode) {
  window.localStorage.setItem(UI_MODE_KEY, next);
  window.dispatchEvent(new Event(UI_MODE_EVENT));
}

const SIMPLE_NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, match: ["/dashboard"] },
  { href: "/barcodes", label: "QR & Barcode Studio", icon: QrCode, match: ["/barcodes"] },
  {
    href: "/packing",
    label: "Pack & Lab QC",
    icon: PackageCheck,
    match: ["/packing", "/quality", "/opening-stock"],
  },
  {
    href: "/dispatch",
    label: "Orders & Dispatch",
    icon: Truck,
    match: [
      "/orders",
      "/dispatch-plan",
      "/dispatch",
      "/dispatch-qc",
      "/invoices",
      "/returns",
    ],
  },
  {
    href: "/stock",
    label: "Stock & Inventory",
    icon: Boxes,
    match: ["/stock", "/transfer", "/lots"],
  },
  { href: "/scanner", label: "Dual Scanner", icon: ScanLine, match: ["/scanner"] },
];

const FULL_NAV_GROUPS = [
  {
    title: "Command",
    items: [
      { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
      { href: "/barcodes", label: "QR & Barcode Studio", icon: QrCode },
      { href: "/scanner", label: "Dual Scanner", icon: ScanLine },
    ],
  },
  {
    title: "Pack & Lab QC",
    items: [
      { href: "/packing", label: "1. Pack Batches", icon: PackageCheck },
      { href: "/quality", label: "2. Lab Quality QC", icon: FlaskConical },
      { href: "/opening-stock", label: "Opening Stock", icon: DatabaseBackup },
    ],
  },
  {
    title: "Orders & Dispatch",
    items: [
      { href: "/orders", label: "Customer POs", icon: ClipboardList },
      { href: "/dispatch-plan", label: "Dispatch Plan", icon: CalendarClock },
      { href: "/dispatch", label: "Load Truck", icon: Truck },
      { href: "/dispatch-qc", label: "Gate Dispatch QC", icon: ShieldCheck },
      { href: "/invoices", label: "Invoice Trace", icon: FileSpreadsheet },
      { href: "/returns", label: "Customer Returns", icon: RotateCcw },
    ],
  },
  {
    title: "Stock & System",
    items: [
      { href: "/stock", label: "Stock & Shelf Life", icon: Boxes },
      { href: "/transfer", label: "Stock Transfers", icon: ArrowRightLeft },
      { href: "/lots", label: "Lot Summary", icon: CheckSquare },
      { href: "/logs", label: "Scan Audit Logs", icon: Activity },
      { href: "/settings", label: "Masters & Config", icon: Settings2 },
    ],
  },
];

const WORKFLOW_HUBS = [
  {
    name: "Pack & Lab QC",
    tabs: [
      { href: "/packing", label: "1. Pack Bags", simple: true },
      { href: "/quality", label: "2. Lab QC Approval", simple: true },
      { href: "/opening-stock", label: "Opening Stock Migration", simple: false },
    ],
  },
  {
    name: "Orders & Dispatch",
    tabs: [
      { href: "/orders", label: "Customer POs", simple: true },
      { href: "/dispatch-plan", label: "Schedule Plan", simple: false },
      { href: "/dispatch", label: "Load Truck", simple: true },
      { href: "/dispatch-qc", label: "Gate Approval", simple: true },
      { href: "/invoices", label: "Invoices", simple: false },
      { href: "/returns", label: "Returns", simple: false },
    ],
  },
  {
    name: "Stock & Yard",
    tabs: [
      { href: "/stock", label: "Live Stock & Shelf Life", simple: true },
      { href: "/transfer", label: "Yard Transfers", simple: false },
      { href: "/lots", label: "Lot Summary", simple: false },
    ],
  },
];

function SidebarContent({
  pathname,
  user,
  uiMode,
  onNavigate,
  onLogout,
}: {
  pathname: string;
  user: AppShellProps["user"];
  uiMode: UiMode;
  onNavigate?: () => void;
  onLogout: () => void;
}) {
  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex h-full flex-col border-r border-zinc-200/85 bg-white">
      <div className="flex h-14 items-center justify-between border-b border-zinc-200/80 px-4">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex items-center gap-2.5"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-700 text-white shadow-xs">
            <Barcode className="h-4 w-4" />
          </span>
          <div>
            <div className="text-sm font-bold tracking-tight text-zinc-950">
              LimeTrace
            </div>
            <div className="text-[10px] font-medium text-zinc-500">
              Quicklime Ops
            </div>
          </div>
        </Link>
      </div>

      {/* Mode Switcher */}
      <div className="px-3 pt-3">
        <div className="grid grid-cols-2 rounded-xl border border-zinc-200 bg-zinc-50 p-1 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setStoredUiMode("simple")}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 transition ${
              uiMode === "simple"
                ? "bg-white text-teal-800 shadow-2xs"
                : "text-zinc-500 hover:text-zinc-900"
            }`}
          >
            <Sparkles className="h-3 w-3" />
            Simple
          </button>
          <button
            type="button"
            onClick={() => setStoredUiMode("full")}
            className={`rounded-lg py-1.5 transition ${
              uiMode === "full"
                ? "bg-white text-zinc-950 shadow-2xs"
                : "text-zinc-500 hover:text-zinc-900"
            }`}
          >
            Full ERP
          </button>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {uiMode === "simple" ? (
          <div className="space-y-1">
            {SIMPLE_NAV.map((item) => {
              const Icon = item.icon;
              const active = item.match.some(
                (m) => pathname === m || pathname.startsWith(`${m}/`)
              );
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium transition ${
                    active
                      ? "bg-teal-50 font-semibold text-teal-800"
                      : "text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? "text-teal-700" : "text-zinc-400"
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
            <div className="pt-3">
              <div className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                Setup &amp; Logs
              </div>
              <Link
                href="/settings"
                onClick={onNavigate}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
                  pathname.startsWith("/settings")
                    ? "bg-teal-50 font-semibold text-teal-800"
                    : "text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950"
                }`}
              >
                <Settings2
                  className={`h-4 w-4 shrink-0 ${
                    pathname.startsWith("/settings")
                      ? "text-teal-700"
                      : "text-zinc-400"
                  }`}
                />
                <span>Settings &amp; Team</span>
              </Link>
              <Link
                href="/logs"
                onClick={onNavigate}
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
                  pathname.startsWith("/logs")
                    ? "bg-teal-50 font-semibold text-teal-800"
                    : "text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950"
                }`}
              >
                <Activity
                  className={`h-4 w-4 shrink-0 ${
                    pathname.startsWith("/logs")
                      ? "text-teal-700"
                      : "text-zinc-400"
                  }`}
                />
                <span>Scan Logs</span>
              </Link>
            </div>
          </div>
        ) : (
          FULL_NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <div className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                {group.title}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    pathname === item.href ||
                    (item.href !== "/dashboard" &&
                      pathname.startsWith(item.href));
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onNavigate}
                      className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                        active
                          ? "bg-teal-50 font-semibold text-teal-800"
                          : "text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950"
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? "text-teal-700" : "text-zinc-400"
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </nav>

      <div className="border-t border-zinc-200/80 p-3">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-zinc-50 px-2.5 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-[11px] font-bold text-white">
              {initials || "OP"}
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-zinc-900">
                {user.name}
              </div>
              <div className="truncate text-[10px] uppercase tracking-wider text-zinc-500">
                {user.role}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-200/70 hover:text-zinc-900"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickCode, setQuickCode] = useState("");
  const uiMode = useSyncExternalStore<UiMode>(
    subscribeUiMode,
    readUiModeSnapshot,
    () => "simple"
  );

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  function handleQuickSearch(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = quickCode.trim();
    if (!cleaned) return;
    setQuickCode("");
    router.push(`/scanner?code=${encodeURIComponent(cleaned)}`);
  }

  const allFullItems = FULL_NAV_GROUPS.flatMap((g) => g.items);
  const currentItem = allFullItems.find(
    (item) =>
      pathname === item.href ||
      (item.href !== "/dashboard" && pathname.startsWith(item.href))
  );

  const activeHub = WORKFLOW_HUBS.find((hub) =>
    hub.tabs.some(
      (t) => pathname === t.href || pathname.startsWith(`${t.href}/`)
    )
  );
  const visibleHubTabs = activeHub
    ? activeHub.tabs.filter(
        (t) =>
          uiMode === "full" ||
          t.simple ||
          pathname === t.href ||
          pathname.startsWith(`${t.href}/`)
      )
    : [];

  return (
    <div className="flex min-h-screen bg-[#f7f8fa] text-zinc-900">
      <aside className="hidden w-64 shrink-0 lg:block print:hidden">
        <div className="sticky top-0 h-screen">
          <SidebarContent
            pathname={pathname}
            user={user}
            uiMode={uiMode}
            onLogout={() => void handleLogout()}
          />
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden print:hidden">
          <div
            className="fixed inset-0 bg-zinc-950/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 h-full w-68">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 z-20 rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-600"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent
              pathname={pathname}
              user={user}
              uiMode={uiMode}
              onNavigate={() => setMobileOpen(false)}
              onLogout={() => void handleLogout()}
            />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-zinc-200/80 bg-white/90 px-4 backdrop-blur sm:px-6 print:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-zinc-200 p-2 text-zinc-600 hover:bg-zinc-50 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="hidden items-center gap-2 text-xs sm:flex">
              <span className="font-medium text-zinc-400">
                {activeHub ? activeHub.name : "Workspace"}
              </span>
              <span className="text-zinc-300">/</span>
              <span className="font-semibold text-zinc-900">
                {currentItem?.label ?? "Operations"}
              </span>
            </div>
          </div>

          <div className="flex flex-1 items-center justify-end gap-2.5 sm:max-w-lg">
            <form onSubmit={handleQuickSearch} className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={quickCode}
                onChange={(e) => setQuickCode(e.target.value)}
                placeholder="Jump to Bag ID (e.g. 00001) or QR token..."
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50/70 py-1.5 pl-8 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-2 focus:ring-teal-600/15"
              />
            </form>
            <Link
              href="/barcodes"
              className="hidden shrink-0 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50 sm:inline-flex"
            >
              <QrCode className="h-3.5 w-3.5 text-teal-700" />
              <span>QR Studio</span>
            </Link>
            <Link
              href="/scanner"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-teal-800"
            >
              <ScanLine className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Scan Bag</span>
            </Link>
          </div>
        </header>

        {visibleHubTabs.length > 1 && (
          <div className="border-b border-zinc-200/70 bg-white/60 px-4 py-2 sm:px-6 lg:px-8 print:hidden">
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-1.5">
              {visibleHubTabs.map((t) => {
                const isActive =
                  pathname === t.href || pathname.startsWith(`${t.href}/`);
                return (
                  <Link
                    key={t.href}
                    href={t.href}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? "bg-zinc-900 text-white"
                        : "bg-white text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                    }`}
                  >
                    {t.label}
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
