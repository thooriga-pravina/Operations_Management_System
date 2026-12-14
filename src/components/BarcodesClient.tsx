"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  ArrowRight,
  Barcode,
  CheckCircle2,
  ExternalLink,
  Eye,
  ImagePlus,
  Layers,
  Plus,
  Printer,
  QrCode,
  Save,
  ScanLine,
  Search,
} from "lucide-react";
import { fmtDateGB } from "@/lib/quicklime";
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

interface TokenItem {
  id: string;
  barcodeNo: string;
  qrToken: string;
  status: string;
  exceptionRemarks: string;
}

interface RecentBagRow {
  id: string;
  barcodeNo: string;
  qrToken: string;
  size: string;
  qty: number;
  lot: string;
  quality: string;
  qualityApproved: boolean;
  publicViewMode: string;
  publicImageId: string | null;
  stealthMode: boolean;
  isActive: boolean;
  packedDate: string;
}

interface ImageOption {
  id: string;
  label: string;
}

interface MasterDefaults {
  defaultPublicViewMode: string;
  defaultPublicImageId: string | null;
  defaultPublicRedirectUrl: string;
}

const MODE_LABELS: Record<string, string> = {
  inherit: "Use Global Default",
  customer_card: "Customer Card Only",
  image_only: "Public Image Only (Stealth)",
  image_and_card: "Image + Customer Card",
  redirect: "Website Redirect",
};

export function BarcodesClient({
  initialCounts,
  initialUnused,
  initialExceptions,
  initialBags,
  publicImages: initialImages,
  initialMasterDefaults,
}: {
  initialCounts: {
    total: number;
    unused: number;
    used: number;
    damaged: number;
    cancelled: number;
  };
  initialUnused: TokenItem[];
  initialExceptions: TokenItem[];
  initialBags: RecentBagRow[];
  publicImages: ImageOption[];
  initialMasterDefaults: MasterDefaults;
}) {
  const [counts, setCounts] = useState(initialCounts);
  const [unused, setUnused] = useState<TokenItem[]>(initialUnused);
  const [exceptions, setExceptions] = useState<TokenItem[]>(initialExceptions);
  const [bags, setBags] = useState<RecentBagRow[]>(initialBags);
  const [publicImages, setPublicImages] =
    useState<ImageOption[]>(initialImages);

  const [tab, setTab] = useState<"qr_control" | "stickers" | "exceptions">(
    "qr_control"
  );
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [studioBag, setStudioBag] = useState<RecentBagRow | null>(null);

  // Global Default Bar (eliminates trip to Settings)
  const [globalMode, setGlobalMode] = useState(
    initialMasterDefaults.defaultPublicViewMode
  );
  const [globalImageId, setGlobalImageId] = useState(
    initialMasterDefaults.defaultPublicImageId ?? ""
  );
  const [globalRedirectUrl, setGlobalRedirectUrl] = useState(
    initialMasterDefaults.defaultPublicRedirectUrl
  );

  // Bulk Bag Update
  const [selectedBagIds, setSelectedBagIds] = useState<Set<string>>(new Set());
  const [bulkMode, setBulkMode] = useState("image_only");
  const [bulkImageId, setBulkImageId] = useState(
    initialImages[0]?.id ?? ""
  );

  // Generator + Lookup + Exceptions
  const [genCount, setGenCount] = useState(20);
  const [justGenerated, setJustGenerated] = useState(false);
  const [exNo, setExNo] = useState("");
  const [exStatus, setExStatus] = useState<"DAMAGED" | "CANCELLED">("DAMAGED");
  const [exRemarks, setExRemarks] = useState("");
  const [lookupInput, setLookupInput] = useState("");
  const [lookupResult, setLookupResult] = useState<{
    token: TokenItem | null;
    bag: {
      id: string;
      barcodeNo: string;
      qrToken: string;
      lot: string;
      packedDate: string;
      manufacturingDate: string;
      size: string;
      qty: number;
      quality: string;
      qualityApproved: boolean;
      location: string;
      allocationStatus: string;
    } | null;
  } | null>(null);

  const [labelBag, setLabelBag] = useState<LabelBagInfo | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => ""
  );

  async function reloadData() {
    const res = await fetch("/api/barcodes");
    if (!res.ok) return;
    const data = (await res.json()) as {
      counts: typeof counts;
      unusedTokens: TokenItem[];
      exceptionTokens: TokenItem[];
      recentBags: RecentBagRow[];
      publicImages?: ImageOption[];
      masterDefaults?: MasterDefaults;
    };
    setCounts(data.counts);
    setUnused(data.unusedTokens);
    setExceptions(data.exceptionTokens);
    setBags(data.recentBags);
    if (data.publicImages) setPublicImages(data.publicImages);
    if (data.masterDefaults) {
      setGlobalMode(data.masterDefaults.defaultPublicViewMode);
      setGlobalImageId(data.masterDefaults.defaultPublicImageId ?? "");
      setGlobalRedirectUrl(data.masterDefaults.defaultPublicRedirectUrl);
    }
  }

  async function uploadPublicImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setNotice(null);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("label", file.name.replace(/\.[^.]+$/, ""));
    const res = await fetch("/api/images", { method: "POST", body: fd });
    const data = (await res.json()) as {
      image?: ImageOption;
      error?: string;
    };
    e.target.value = "";
    if (!res.ok || !data.image) {
      setError(data.error || "Image upload failed.");
      return;
    }
    setPublicImages((prev) => [data.image!, ...prev]);
    setGlobalImageId(data.image.id);
    setBulkImageId(data.image.id);
    if (studioBag) {
      setStudioBag({ ...studioBag, publicImageId: data.image.id });
    }
    setNotice(
      `Uploaded "${data.image.label}". Select it below or apply to bags in one click.`
    );
  }

  async function saveGlobalDefaults() {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/master", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        defaultPublicViewMode: globalMode,
        defaultPublicImageId: globalImageId || null,
        defaultPublicRedirectUrl: globalRedirectUrl,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "Failed to save global defaults.");
      return;
    }
    setNotice(
      `Global Public QR default saved (${MODE_LABELS[globalMode] ?? globalMode}).`
    );
    await reloadData();
  }

  async function handleGenerate() {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/barcodes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ count: Number(genCount) }),
    });
    const data = (await res.json()) as {
      created?: TokenItem[];
      error?: string;
    };
    if (!res.ok || !data.created) {
      setError(data.error || "Failed to generate barcodes.");
      return;
    }
    setCreateDrawerOpen(false);
    setTab("stickers");
    setJustGenerated(true);
    setNotice(
      `Created ${data.created.length} dual Barcode + QR stickers (${data.created[0].barcodeNo} – ${data.created[data.created.length - 1].barcodeNo}).`
    );
    await reloadData();
  }

  async function handleBulkApply() {
    if (selectedBagIds.size === 0) return;
    setError(null);
    setNotice(null);
    const res = await fetch("/api/barcodes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "bulkUpdatePublicView",
        bagIds: Array.from(selectedBagIds),
        publicViewMode: bulkMode,
        publicImageId: bulkImageId || null,
      }),
    });
    const data = (await res.json()) as {
      updatedCount?: number;
      error?: string;
    };
    if (!res.ok) {
      setError(data.error || "Bulk update failed.");
      return;
    }
    setSelectedBagIds(new Set());
    setNotice(
      `Updated ${data.updatedCount} bag(s) to "${MODE_LABELS[bulkMode] ?? bulkMode}".`
    );
    await reloadData();
  }

  async function updateBagPublicView(
    bagId: string,
    patch: {
      publicViewMode?: string;
      publicImageId?: string | null;
      isActive?: boolean;
    }
  ) {
    const res = await fetch("/api/barcodes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "updateBagPublicView",
        bagId,
        ...patch,
      }),
    });
    if (res.ok) {
      await reloadData();
      if (studioBag && studioBag.id === bagId) {
        setStudioBag((prev) => (prev ? { ...prev, ...patch } : null));
      }
      setNotice("Bag QR setting updated.");
    }
  }

  async function handleException(action: "markException" | "restoreUnused") {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/barcodes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        barcodeNo: exNo,
        status: exStatus,
        remarks: exRemarks,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "Action failed.");
      return;
    }
    setNotice(
      action === "restoreUnused"
        ? `Restored barcode ${exNo} to UNUSED.`
        : `Marked barcode ${exNo} as ${exStatus}.`
    );
    setExNo("");
    setExRemarks("");
    await reloadData();
  }

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!lookupInput.trim()) return;
    const res = await fetch(
      `/api/barcodes?q=${encodeURIComponent(lookupInput.trim())}`
    );
    const data = (await res.json()) as typeof lookupResult;
    setLookupResult(data);
  }

  const originParam = origin ? `&origin=${encodeURIComponent(origin)}` : "";
  const allChecked =
    bags.length > 0 && selectedBagIds.size === bags.length;

  return (
    <div className="space-y-6">
      {/* Always-visible Action Header */}
      <div className="print:hidden">
        <PageHeader
          eyebrow="QR & Barcode Studio"
          title="Create Codes, Manage Images & Public Views"
          description="Create dual QR + Code 128 stickers, upload showcase images, or change what outsiders see — all from one place."
          actions={
            <>
              <label className={`${ui.btnSecondary} cursor-pointer`}>
                <ImagePlus className="h-3.5 w-3.5 text-teal-700" />
                <span>Upload Public Image</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={uploadPublicImage}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => setCreateDrawerOpen(true)}
                className={ui.btnTeal}
              >
                <Plus className="h-3.5 w-3.5" />
                Create QR &amp; Barcodes
              </button>
            </>
          }
        />
      </div>

      {/* KPI Strip + Tab Switcher */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
        <KpiCard
          label="Total Pre-Generated"
          value={counts.total}
          tone="zinc"
          icon={<Layers className="h-4 w-4" />}
        />
        <KpiCard
          label="Ready Unused Stickers"
          value={counts.unused}
          sublabel="Click to print unused sheet"
          tone="emerald"
          icon={<CheckCircle2 className="h-4 w-4" />}
          onClick={() => setTab("stickers")}
        />
        <KpiCard
          label="Active Bag Stickers"
          value={counts.used}
          sublabel="Click to edit public QR view"
          tone="teal"
          icon={<Barcode className="h-4 w-4" />}
          onClick={() => setTab("qr_control")}
        />
        <KpiCard
          label="Damaged / Cancelled"
          value={counts.damaged + counts.cancelled}
          tone="rose"
          icon={<AlertOctagon className="h-4 w-4" />}
          onClick={() => setTab("exceptions")}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-1">
          {(
            [
              ["qr_control", `Bags & Public View (${bags.length})`],
              ["stickers", `Printable Stickers (${counts.unused} ready)`],
              ["exceptions", "Exceptions & Lookup"],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                tab === k
                  ? "bg-zinc-900 text-white"
                  : "text-zinc-600 hover:text-zinc-950"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2 print:hidden">
        <AlertBanner type="error" message={error} />
        <AlertBanner
          type="success"
          message={notice}
          action={
            justGenerated ? (
              <Link href="/packing" className={ui.btnTeal}>
                Pack These Stickers Now
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : undefined
          }
        />
      </div>

      {tab === "qr_control" && (
        <div className="space-y-5 print:hidden">
          {/* Direct Global Public QR Control Bar */}
          <SurfaceCard
            title="Global Public QR Default"
            subtitle="Applies to all bags set to 'Use Global Default' when outsiders scan with a normal phone camera"
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className={ui.label}>Default Public View Mode</label>
                <select
                  value={globalMode}
                  onChange={(e) => setGlobalMode(e.target.value)}
                  className={ui.select}
                >
                  <option value="customer_card">
                    Customer Card Only (Verified Info)
                  </option>
                  <option value="image_only">
                    Public Image Only (Stealth — No Data)
                  </option>
                  <option value="image_and_card">
                    Public Image + Customer Card
                  </option>
                  <option value="redirect">External Website Redirect</option>
                </select>
              </div>
              <div>
                <label className={ui.label}>Default Showcase Image</label>
                <select
                  value={globalImageId}
                  onChange={(e) => setGlobalImageId(e.target.value)}
                  className={ui.select}
                >
                  {publicImages.map((img) => (
                    <option key={img.id} value={img.id}>
                      {img.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={ui.label}>Redirect URL (if Redirect mode)</label>
                <input
                  type="url"
                  value={globalRedirectUrl}
                  onChange={(e) => setGlobalRedirectUrl(e.target.value)}
                  placeholder="https://your-site.com"
                  className={ui.input}
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={saveGlobalDefaults}
                  className={`${ui.btnPrimary} w-full`}
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Global Default
                </button>
              </div>
            </div>
          </SurfaceCard>

          {/* Bulk Apply Bar */}
          {selectedBagIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-300 bg-teal-50/70 px-4 py-3">
              <div className="text-xs font-semibold text-teal-950">
                {selectedBagIds.size} bag(s) selected — change all at once:
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={bulkMode}
                  onChange={(e) => setBulkMode(e.target.value)}
                  className="rounded-xl border border-teal-200 bg-white px-2.5 py-1.5 text-xs font-medium"
                >
                  <option value="inherit">Use Global Default</option>
                  <option value="customer_card">Customer Card Only</option>
                  <option value="image_only">Public Image Only (Stealth)</option>
                  <option value="image_and_card">Image + Customer Card</option>
                  <option value="redirect">Website Redirect</option>
                </select>
                <select
                  value={bulkImageId}
                  onChange={(e) => setBulkImageId(e.target.value)}
                  className="rounded-xl border border-teal-200 bg-white px-2.5 py-1.5 text-xs font-medium"
                >
                  <option value="">Default Showcase</option>
                  {publicImages.map((img) => (
                    <option key={img.id} value={img.id}>
                      {img.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleBulkApply}
                  className={ui.btnTeal}
                >
                  Apply to Selected ({selectedBagIds.size})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedBagIds(new Set())}
                  className={ui.btnSecondary}
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {/* Bags Table */}
          <SurfaceCard
            title="Bag-Level QR & Image Control"
            subtitle="Tick checkboxes to update multiple bags together, or click Studio on any row to preview outsider vs. staff screens"
          >
            <div className={ui.tableWrap}>
              <table className="w-full min-w-[960px] text-left">
                <thead className={ui.thead}>
                  <tr>
                    <th className={ui.th}>
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedBagIds(new Set(bags.map((b) => b.id)));
                          } else {
                            setSelectedBagIds(new Set());
                          }
                        }}
                        className="h-4 w-4 accent-teal-700"
                      />
                    </th>
                    <th className={ui.th}>Barcode</th>
                    <th className={ui.th}>Spec / Lot</th>
                    <th className={ui.th}>Public QR Behavior</th>
                    <th className={ui.th}>Public Image</th>
                    <th className={ui.th}>Active</th>
                    <th className={ui.th}>Preview &amp; Label</th>
                  </tr>
                </thead>
                <tbody>
                  {bags.map((b) => (
                    <tr key={b.id} className={ui.tr}>
                      <td className={ui.td}>
                        <input
                          type="checkbox"
                          checked={selectedBagIds.has(b.id)}
                          onChange={(e) => {
                            const next = new Set(selectedBagIds);
                            if (e.target.checked) next.add(b.id);
                            else next.delete(b.id);
                            setSelectedBagIds(next);
                          }}
                          className="h-4 w-4 accent-teal-700"
                        />
                      </td>
                      <td className={`${ui.td} font-mono font-bold text-zinc-950`}>
                        {b.barcodeNo}
                      </td>
                      <td className={ui.td}>
                        <div className="text-xs font-medium text-zinc-900">
                          {b.size} • {b.qty.toFixed(3)} MT
                        </div>
                        <div className="font-mono text-[11px] text-zinc-400">
                          {b.lot}
                        </div>
                      </td>
                      <td className={ui.td}>
                        <select
                          value={b.publicViewMode}
                          onChange={(e) =>
                            void updateBagPublicView(b.id, {
                              publicViewMode: e.target.value,
                            })
                          }
                          className="rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 outline-none focus:border-teal-600"
                        >
                          <option value="inherit">Use Global Default</option>
                          <option value="customer_card">
                            Customer Card Only
                          </option>
                          <option value="image_only">
                            Public Image Only (Stealth)
                          </option>
                          <option value="image_and_card">
                            Image + Customer Card
                          </option>
                          <option value="redirect">External Redirect</option>
                        </select>
                      </td>
                      <td className={ui.td}>
                        <select
                          value={b.publicImageId ?? ""}
                          onChange={(e) =>
                            void updateBagPublicView(b.id, {
                              publicImageId: e.target.value || null,
                            })
                          }
                          className="rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 outline-none focus:border-teal-600"
                        >
                          <option value="">Default Showcase</option>
                          {publicImages.map((img) => (
                            <option key={img.id} value={img.id}>
                              {img.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className={ui.td}>
                        <input
                          type="checkbox"
                          checked={b.isActive}
                          onChange={(e) =>
                            void updateBagPublicView(b.id, {
                              isActive: e.target.checked,
                            })
                          }
                          className="h-4 w-4 accent-teal-700"
                        />
                      </td>
                      <td className={ui.td}>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setStudioBag(b)}
                            className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                          >
                            <Eye className="h-3 w-3" />
                            Studio
                          </button>
                          <a
                            href={`/q/${b.qrToken}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Test
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              setLabelBag({
                                barcodeNo: b.barcodeNo,
                                qrToken: b.qrToken,
                                manufacturingDate: b.packedDate,
                                packedDate: b.packedDate,
                                size: b.size,
                                qty: b.qty,
                                quality: b.quality,
                                qualityApproved: b.qualityApproved,
                              })
                            }
                            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                          >
                            Label
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SurfaceCard>
        </div>
      )}

      {tab === "stickers" && (
        <SurfaceCard
          title="Printable Pre-Generated Sticker Sheet"
          subtitle="Unused Code 128 + QR pairs ready for bag labels and automated packing binding"
          action={
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setCreateDrawerOpen(true)}
                className={ui.btnTeal}
              >
                <Plus className="h-3.5 w-3.5" />
                Generate More
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className={ui.btnSecondary}
              >
                <Printer className="h-3.5 w-3.5" />
                Print Unused Sheet
              </button>
              <Link href="/packing" className={ui.btnPrimary}>
                Pack Bags Now
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {unused.slice(0, 40).map((t) => (
              <div
                key={t.id}
                className="grid break-inside-avoid grid-cols-[1.4fr_0.8fr] items-center gap-2 rounded-2xl border border-zinc-300 bg-white p-3 text-center"
              >
                <div>
                  <img
                    src={`/api/barcodes/code?type=barcode&barcodeNo=${encodeURIComponent(t.barcodeNo)}&format=svg`}
                    alt={t.barcodeNo}
                    className="mx-auto max-h-12 w-full object-contain"
                  />
                  <div className="mt-1 font-mono text-base font-black tracking-widest text-zinc-950">
                    {t.barcodeNo}
                  </div>
                  <div className="text-[10px] font-semibold text-zinc-400">
                    PRE-PRINTED • READY
                  </div>
                </div>
                <div>
                  <img
                    src={`/api/barcodes/code?type=qr&barcodeNo=${encodeURIComponent(t.barcodeNo)}&format=png${originParam}`}
                    alt={`QR ${t.barcodeNo}`}
                    className="mx-auto h-20 w-20"
                  />
                  <div className="text-[9px] font-bold text-zinc-600">
                    SCAN QR
                  </div>
                </div>
              </div>
            ))}
          </div>
        </SurfaceCard>
      )}

      {tab === "exceptions" && (
        <div className="grid gap-6 lg:grid-cols-2 print:hidden">
          <SurfaceCard
            title="Sticker Exceptions"
            subtitle="Retire damaged/lost labels or restore unused pool codes"
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                placeholder="Barcode (e.g. 00012)"
                value={exNo}
                onChange={(e) => setExNo(e.target.value)}
                className={ui.input}
              />
              <select
                value={exStatus}
                onChange={(e) =>
                  setExStatus(
                    e.target.value === "CANCELLED" ? "CANCELLED" : "DAMAGED"
                  )
                }
                className={ui.select}
              >
                <option value="DAMAGED">DAMAGED</option>
                <option value="CANCELLED">CANCELLED</option>
              </select>
              <input
                type="text"
                placeholder="Reason / notes"
                value={exRemarks}
                onChange={(e) => setExRemarks(e.target.value)}
                className={ui.input}
              />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleException("markException")}
                className={ui.btnDanger}
              >
                Mark Exception
              </button>
              <button
                type="button"
                onClick={() => handleException("restoreUnused")}
                className={ui.btnSecondary}
              >
                Restore to Unused
              </button>
            </div>
            {exceptions.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {exceptions.slice(0, 12).map((e) => (
                  <StatusBadge key={e.id} tone="rose">
                    {e.barcodeNo} ({e.status})
                  </StatusBadge>
                ))}
              </div>
            )}
          </SurfaceCard>

          <SurfaceCard
            title="Quick Sticker Status Lookup"
            subtitle="Check sticker state or jump straight to printable bag label"
          >
            <form onSubmit={handleLookup} className="flex gap-2">
              <input
                type="text"
                placeholder="Enter barcode number (e.g. 00001)"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                className={`${ui.input} font-mono`}
              />
              <button type="submit" className={ui.btnPrimary}>
                <Search className="h-3.5 w-3.5" />
                Lookup
              </button>
            </form>
            {lookupResult && (
              <div className="mt-4 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-xs">
                {lookupResult.bag ? (
                  <div className="space-y-2">
                    <div className="font-mono text-sm font-bold text-zinc-950">
                      Bag {lookupResult.bag.barcodeNo} •{" "}
                      {lookupResult.bag.allocationStatus}
                    </div>
                    <div className="text-zinc-600">
                      Lot: {lookupResult.bag.lot} • {lookupResult.bag.size} •{" "}
                      {lookupResult.bag.qty.toFixed(3)} MT •{" "}
                      {fmtDateGB(lookupResult.bag.packedDate)}
                    </div>
                    <button
                      type="button"
                      onClick={() => setLabelBag(lookupResult.bag)}
                      className={ui.btnTeal}
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      Open Bag Label
                    </button>
                  </div>
                ) : lookupResult.token ? (
                  <div className="font-medium text-zinc-700">
                    Sticker{" "}
                    <strong className="font-mono">
                      {lookupResult.token.barcodeNo}
                    </strong>
                    :{" "}
                    <StatusBadge tone="zinc">
                      {lookupResult.token.status}
                    </StatusBadge>
                  </div>
                ) : (
                  <div className="font-medium text-rose-700">
                    Barcode not found in pool.
                  </div>
                )}
              </div>
            )}
          </SurfaceCard>
        </div>
      )}

      {/* Create QR & Barcodes SlideDrawer */}
      <SlideDrawer
        open={createDrawerOpen}
        onClose={() => setCreateDrawerOpen(false)}
        title="Create QR Codes & Code 128 Barcodes"
        subtitle="Generates serial barcodes paired with unique dynamic QR URLs (/q/token)"
      >
        <div className="space-y-5">
          <div>
            <label className={ui.label}>Number of Dual Stickers (1–200)</label>
            <input
              type="number"
              min={1}
              max={200}
              value={genCount}
              onChange={(e) => setGenCount(Number(e.target.value))}
              className={`${ui.input} font-mono text-base`}
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[10, 20, 50, 100].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setGenCount(preset)}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:border-teal-500"
                >
                  +{preset} stickers
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-600">
            <strong className="text-zinc-900">How this works:</strong> Each
            sticker gets a sequential barcode (e.g. next in sequence after{" "}
            <code className="font-mono">
              {unused[0]?.barcodeNo || "current pool"}
            </code>
            ) and a dynamic QR code whose public screen you can switch anytime
            without reprinting the sticker.
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            className={`${ui.btnTeal} w-full py-2.5`}
          >
            <Plus className="h-4 w-4" />
            Generate {genCount} Stickers &amp; View Sheet
          </button>
        </div>
      </SlideDrawer>

      {/* Bag QR Studio Side-by-Side Drawer */}
      <SlideDrawer
        open={Boolean(studioBag)}
        onClose={() => setStudioBag(null)}
        title={
          studioBag
            ? `Bag ${studioBag.barcodeNo} — QR View Studio`
            : "Bag QR Studio"
        }
        subtitle="Edit what external scanners see vs. internal team traceability"
      >
        {studioBag && (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={ui.label}>Outsider QR Behavior</label>
                <select
                  value={studioBag.publicViewMode}
                  onChange={(e) =>
                    void updateBagPublicView(studioBag.id, {
                      publicViewMode: e.target.value,
                    })
                  }
                  className={ui.select}
                >
                  <option value="inherit">Use Global Default</option>
                  <option value="customer_card">Customer Card Only</option>
                  <option value="image_only">Public Image Only (Stealth)</option>
                  <option value="image_and_card">Image + Customer Card</option>
                  <option value="redirect">External Website Redirect</option>
                </select>
              </div>
              <div>
                <label className={ui.label}>Public Showcase Image</label>
                <select
                  value={studioBag.publicImageId ?? ""}
                  onChange={(e) =>
                    void updateBagPublicView(studioBag.id, {
                      publicImageId: e.target.value || null,
                    })
                  }
                  className={ui.select}
                >
                  <option value="">Default Showcase</option>
                  {publicImages.map((img) => (
                    <option key={img.id} value={img.id}>
                      {img.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5">
              <label className="flex items-center gap-2 text-xs font-medium text-zinc-800">
                <input
                  type="checkbox"
                  checked={studioBag.isActive}
                  onChange={(e) =>
                    void updateBagPublicView(studioBag.id, {
                      isActive: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-teal-700"
                />
                QR Link Active
              </label>
              <label className={`${ui.btnSecondary} cursor-pointer`}>
                <ImagePlus className="h-3.5 w-3.5 text-teal-700" />
                <span>Upload New Image</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={uploadPublicImage}
                  className="hidden"
                />
              </label>
            </div>

            {/* Side-by-Side Comparison */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-zinc-200 bg-white p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
                    Outsider Screen
                  </span>
                  <a
                    href={`/q/${studioBag.qrToken}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline"
                  >
                    Open Live
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-700">
                  <div className="font-semibold text-zinc-950">
                    Mode:{" "}
                    {MODE_LABELS[
                      studioBag.publicViewMode === "inherit"
                        ? globalMode
                        : studioBag.publicViewMode
                    ] ?? studioBag.publicViewMode}
                  </div>
                  <div className="mt-1 text-[11px] text-zinc-500">
                    {(studioBag.publicViewMode === "inherit"
                      ? globalMode
                      : studioBag.publicViewMode) === "image_only"
                      ? "Shows strictly the assigned showcase image — zero bag info or login hints."
                      : "Shows verified bag QC & product specs only — internal plant, batch & customer data remain hidden."}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-zinc-200 bg-zinc-950 p-4 text-white">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-400">
                    Staff Traceability
                  </span>
                  <Link
                    href={`/scanner?code=${encodeURIComponent(studioBag.barcodeNo)}`}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-300 hover:underline"
                  >
                    Open Trace
                    <ScanLine className="h-3 w-3" />
                  </Link>
                </div>
                <div className="space-y-1 text-xs text-zinc-300">
                  <div>
                    Barcode:{" "}
                    <strong className="font-mono text-white">
                      {studioBag.barcodeNo}
                    </strong>
                  </div>
                  <div>Lot: {studioBag.lot}</div>
                  <div>
                    Size &amp; Weight: {studioBag.size} •{" "}
                    {studioBag.qty.toFixed(3)} MT
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setLabelBag({
                    barcodeNo: studioBag.barcodeNo,
                    qrToken: studioBag.qrToken,
                    manufacturingDate: studioBag.packedDate,
                    packedDate: studioBag.packedDate,
                    size: studioBag.size,
                    qty: studioBag.qty,
                    quality: studioBag.quality,
                    qualityApproved: studioBag.qualityApproved,
                  });
                }}
                className={ui.btnPrimary}
              >
                <Printer className="h-3.5 w-3.5" />
                Open Label Studio / Print
              </button>
            </div>
          </div>
        )}
      </SlideDrawer>

      <BagLabelModal bag={labelBag} onClose={() => setLabelBag(null)} />
    </div>
  );
}
