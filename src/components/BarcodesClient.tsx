"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  ArrowRight,
  Barcode,
  Check,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  ImagePlus,
  Layers,
  Lock,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Save,
  ScanLine,
  Search,
  Trash2,
} from "lucide-react";
import {
  DEFAULT_PUBLIC_FIELDS,
  QC_REJECTED_LABEL,
  fmtDateGB,
  getBagQcDisplay,
  PUBLIC_FIELD_OPTIONS,
  type PublicFieldKey,
} from "@/lib/quicklime";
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
  qcPurity: number | null;
  publicViewMode: string;
  publicImageId: string | null;
  publicRedirectUrl: string;
  publicNote: string;
  stealthMode: boolean;
  isActive: boolean;
  packedDate: string;
  dispatchStatus: string;
}

interface FullBagDetail {
  id: string;
  barcodeNo: string;
  qrToken: string;
  packedDate: string;
  manufacturingDate: string;
  shift: string;
  kiln: string;
  screen: string;
  size: string;
  silo: string;
  qty: number;
  location: string;
  packedBy: string;
  remarks: string;
  lot: string;
  quality: string;
  qualityApproved: boolean;
  qcPurity: number | null;
  qcBy: string;
  qcDate: string;
  qcRemarks: string;
  rawPublicViewMode: string;
  publicViewMode: string;
  publicImage: { id: string; label: string } | null;
  publicRedirectUrl: string;
  publicVisibleFields: PublicFieldKey[] | null;
  publicNote: string;
  isActive: boolean;
  allocationStatus: string;
  dispatchInfo: {
    truckBatchId: string;
    vehicle: string;
    poNumber: string;
    customer: string;
  } | null;
}

interface ImageOption {
  id: string;
  label: string;
  isBuiltIn: boolean;
}

interface MasterDefaults {
  defaultPublicViewMode: string;
  defaultPublicImageId: string | null;
  defaultPublicRedirectUrl: string;
  publicBrandTitle: string;
  publicFooterNote: string;
  publicVisibleFields: PublicFieldKey[];
}

interface MasterOptions {
  kilns: string[];
  screens: string[];
  sizes: string[];
  silos: string[];
  shifts: string[];
  qualities: string[];
  locations: string[];
  packingTeam: string[];
  qualityTeam: string[];
}

const SIMPLE_MODE_CARDS = [
  {
    value: "image_only",
    title: "Only a Photo",
    hint: "Shows 1 picture only — zero bag text",
  },
  {
    value: "customer_card",
    title: "Bag Info Card",
    hint: "Shows quality, weight & date only",
  },
  {
    value: "image_and_card",
    title: "Photo + Info Card",
    hint: "Picture on top + bag details below",
  },
  {
    value: "redirect",
    title: "Open a Website",
    hint: "Sends phone straight to your URL",
  },
] as const;

const MODE_LABELS: Record<string, string> = {
  inherit: "Following Company Default",
  customer_card: "Bag Info Card",
  image_only: "Only a Photo",
  image_and_card: "Photo + Info Card",
  redirect: "Open a Website",
};

function ModeChoiceGrid({
  mode,
  redirectUrl,
  onSelectMode,
  onChangeRedirectUrl,
}: {
  mode: string;
  redirectUrl: string;
  onSelectMode: (nextMode: string) => void;
  onChangeRedirectUrl: (url: string) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {SIMPLE_MODE_CARDS.map((card) => {
          const active = mode === card.value;
          return (
            <button
              key={card.value}
              type="button"
              onClick={() => onSelectMode(card.value)}
              className={`rounded-xl border p-3 text-left transition ${
                active
                  ? "border-teal-600 bg-teal-50/80 ring-2 ring-teal-600/20"
                  : "border-zinc-200 bg-white hover:border-zinc-300"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-950">
                  {card.title}
                </span>
                {active && (
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white">
                    <Check className="h-2.5 w-2.5" />
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-zinc-500">
                {card.hint}
              </p>
            </button>
          );
        })}
      </div>

      {mode === "redirect" && (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
          <label className={ui.label}>Website URL to Open</label>
          <input
            type="url"
            value={redirectUrl}
            onChange={(e) => onChangeRedirectUrl(e.target.value)}
            placeholder="https://your-company.com/product"
            className={ui.input}
          />
        </div>
      )}
    </div>
  );
}

function PhoneQrPreview({
  mode,
  image,
  brandTitle,
  footerNote,
  visibleFields,
  customNote,
  redirectUrl,
  isActive = true,
  sampleBag,
  liveQrHref,
}: {
  mode: string;
  image: ImageOption | undefined;
  brandTitle: string;
  footerNote: string;
  visibleFields: PublicFieldKey[];
  customNote?: string;
  redirectUrl?: string;
  isActive?: boolean;
  sampleBag?: {
    barcodeNo: string;
    size: string;
    qty: number;
    quality: string;
    qualityApproved: boolean;
    qcPurity: number | null;
    lot: string;
    packedDate: string;
  };
  liveQrHref?: string;
}) {
  const show = new Set<PublicFieldKey>(visibleFields);
  const bagNo = sampleBag?.barcodeNo ?? "00001";
  const bagQty = (sampleBag?.qty ?? 1.02).toFixed(3);
  const bagSize = sampleBag?.size ?? "K1 Size 1";
  const bagQuality = sampleBag?.qualityApproved
    ? sampleBag.quality
    : "High Purity";
  const bagPurity = sampleBag?.qcPurity ?? 94.2;
  const bagDate = sampleBag ? fmtDateGB(sampleBag.packedDate) : "14 Dec 2026";
  const bagLot = sampleBag?.lot ?? "K1-HP-K1Size1-S1";

  return (
    <div className="flex flex-col items-center rounded-2xl border border-zinc-200 bg-zinc-100/70 p-4">
      <div className="mb-2.5 flex w-full items-center justify-between text-[11px]">
        <span className="font-bold uppercase tracking-wider text-zinc-500">
          Customer Phone Preview
        </span>
        {liveQrHref && (
          <a
            href={liveQrHref}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
          >
            Test Real Page
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      {/* Mini Phone Frame */}
      <div className="w-full max-w-[260px] overflow-hidden rounded-[24px] border-4 border-zinc-900 bg-[#f4f5f7] shadow-md">
        <div className="flex items-center justify-center bg-zinc-900 py-1">
          <div className="h-1.5 w-12 rounded-full bg-zinc-700" />
        </div>

        <div className="min-h-[240px] p-2.5">
          {!isActive ? (
            <div className="flex h-52 flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white p-4 text-center">
              <div className="text-xs font-bold text-zinc-900">
                Content Unavailable
              </div>
              <p className="mt-1 text-[10px] text-zinc-500">
                This QR link is currently turned off.
              </p>
            </div>
          ) : mode === "redirect" ? (
            <div className="flex h-52 flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white p-4 text-center">
              <ExternalLink className="h-6 w-6 text-teal-600" />
              <div className="mt-2 text-xs font-bold text-zinc-900">
                Opens Your Website
              </div>
              <div className="mt-1 break-all rounded bg-zinc-100 px-2 py-1 font-mono text-[10px] text-zinc-600">
                {redirectUrl?.trim() || "Enter URL on the left"}
              </div>
            </div>
          ) : mode === "image_only" ? (
            <div className="rounded-2xl border border-zinc-200 bg-white p-2 shadow-2xs">
              {image ? (
                <img
                  src={`/api/images/${encodeURIComponent(image.id)}/file`}
                  alt={image.label}
                  className="mx-auto max-h-56 w-full rounded-xl object-contain"
                />
              ) : (
                <div className="flex h-48 items-center justify-center text-[11px] text-zinc-400">
                  Pick a photo on the left
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xs">
              <div className="bg-zinc-950 px-3 py-2.5 text-white">
                <div className="mb-1.5 inline-block rounded-md bg-white px-2 py-0.5">
                  <img
                    src="/easternbulk-logo.png"
                    alt="EasternBulk"
                    className="h-4 w-auto object-contain"
                  />
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-[8px] font-bold uppercase tracking-wider text-teal-400">
                    {brandTitle || "EASTERNBULK • QUICKLIME"}
                  </span>
                  {show.has("quality") && (
                    <span className="shrink-0 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[8px] font-semibold text-emerald-300">
                      Verified Pass
                    </span>
                  )}
                </div>
                <div className="mt-1 text-xs font-bold">
                  {show.has("barcode") ? `Bag ${bagNo}` : "Verified Pass"}
                </div>
              </div>

              <div className="space-y-2 p-2.5">
                {mode === "image_and_card" && image && (
                  <div className="overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 p-1">
                    <img
                      src={`/api/images/${encodeURIComponent(image.id)}/file`}
                      alt={image.label}
                      className="mx-auto max-h-24 w-auto rounded object-contain"
                    />
                  </div>
                )}

                {show.has("quality") && (
                  <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5">
                    <div className="text-[10px] font-bold text-emerald-950">
                      {bagQuality}
                    </div>
                    {show.has("purity") && (
                      <div className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700">
                        {bagPurity}%
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1 text-[9px]">
                  {!show.has("quality") && show.has("purity") && (
                    <div className="rounded border border-zinc-200 bg-zinc-50 p-1.5">
                      <div className="text-zinc-400">Purity CaO</div>
                      <div className="font-mono font-bold text-zinc-900">
                        {bagPurity}%
                      </div>
                    </div>
                  )}
                  {show.has("mfgDate") && (
                    <div className="rounded border border-zinc-200 bg-zinc-50 p-1.5">
                      <div className="text-zinc-400">Date</div>
                      <div className="font-semibold text-zinc-900">
                        {bagDate}
                      </div>
                    </div>
                  )}
                  {show.has("weight") && (
                    <div className="rounded border border-zinc-200 bg-zinc-50 p-1.5">
                      <div className="text-zinc-400">Weight</div>
                      <div className="font-mono font-semibold text-zinc-900">
                        {bagQty} MT
                      </div>
                    </div>
                  )}
                  {show.has("size") && (
                    <div className="rounded border border-zinc-200 bg-zinc-50 p-1.5">
                      <div className="text-zinc-400">Size</div>
                      <div className="font-semibold text-zinc-900">
                        {bagSize}
                      </div>
                    </div>
                  )}
                  {show.has("silo") && (
                    <div className="rounded border border-zinc-200 bg-zinc-50 p-1.5">
                      <div className="text-zinc-400">Silo</div>
                      <div className="font-semibold text-zinc-900">Silo 1</div>
                    </div>
                  )}
                  {show.has("lot") && (
                    <div className="col-span-2 truncate rounded border border-zinc-200 bg-zinc-50 px-1.5 py-1 font-mono text-[8px] text-zinc-700">
                      Lot: {bagLot}
                    </div>
                  )}
                </div>

                {customNote?.trim() && (
                  <div className="rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-[9px] font-medium text-teal-950">
                    {customNote}
                  </div>
                )}

                {footerNote?.trim() && (
                  <div className="border-t border-zinc-100 pt-1.5 text-center text-[8px] text-zinc-400">
                    {footerNote}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ImageGalleryPicker({
  images,
  selectedId,
  uploading,
  onSelect,
  onUpload,
  onDelete,
  allowUseDefaultOption,
}: {
  images: ImageOption[];
  selectedId: string | null;
  uploading: boolean;
  onSelect: (id: string | null) => void;
  onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onDelete: (img: ImageOption) => void;
  allowUseDefaultOption?: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          Showcase Image
        </span>
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100">
          <ImagePlus className="h-3.5 w-3.5" />
          <span>{uploading ? "Uploading..." : "+ Upload Image"}</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={uploading}
            onChange={onUpload}
            className="hidden"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {allowUseDefaultOption && (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className={`flex flex-col items-center justify-center rounded-xl border p-2.5 text-center transition ${
              selectedId === null
                ? "border-teal-600 bg-teal-50/70 ring-2 ring-teal-600/20"
                : "border-zinc-200 bg-zinc-50 hover:border-zinc-300"
            }`}
          >
            <QrCode className="h-6 w-6 text-zinc-500" />
            <span className="mt-1.5 text-[11px] font-semibold text-zinc-800">
              Use Global Image
            </span>
          </button>
        )}

        {images.map((img) => {
          const active = selectedId === img.id;
          return (
            <div
              key={img.id}
              className={`group relative overflow-hidden rounded-xl border bg-white transition ${
                active
                  ? "border-teal-600 ring-2 ring-teal-600/20"
                  : "border-zinc-200 hover:border-zinc-300"
              }`}
            >
              <button
                type="button"
                onClick={() => onSelect(img.id)}
                className="block w-full text-left"
              >
                <div className="flex h-20 w-full items-center justify-center bg-zinc-50 p-1.5">
                  <img
                    src={`/api/images/${encodeURIComponent(img.id)}/file`}
                    alt={img.label}
                    className="max-h-full max-w-full rounded-lg object-contain"
                  />
                </div>
                <div className="flex items-center justify-between gap-1 border-t border-zinc-100 px-2 py-1.5">
                  <span className="truncate text-[11px] font-medium text-zinc-800">
                    {img.label}
                  </span>
                  {active && (
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>
              </button>

              {!img.isBuiltIn && (
                <button
                  type="button"
                  title={`Delete "${img.label}"`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(img);
                  }}
                  className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-lg border border-rose-200 bg-white/95 text-rose-600 shadow-xs transition hover:bg-rose-600 hover:text-white"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PublicFieldsChecklist({
  selected,
  onChange,
}: {
  selected: PublicFieldKey[];
  onChange: (next: PublicFieldKey[]) => void;
}) {
  const activeSet = new Set(selected);
  return (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
      {PUBLIC_FIELD_OPTIONS.map((opt) => {
        const checked = activeSet.has(opt.key);
        return (
          <label
            key={opt.key}
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
              checked
                ? "border-teal-500 bg-teal-50/70 text-teal-950"
                : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
            }`}
          >
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => {
                if (e.target.checked) {
                  onChange(
                    PUBLIC_FIELD_OPTIONS.filter(
                      (o) => o.key === opt.key || activeSet.has(o.key)
                    ).map((o) => o.key)
                  );
                } else {
                  onChange(selected.filter((k) => k !== opt.key));
                }
              }}
              className="h-3.5 w-3.5 accent-teal-700"
            />
            <span className="truncate">{opt.label}</span>
          </label>
        );
      })}
    </div>
  );
}

export function BarcodesClient({
  initialCounts,
  initialUnused,
  initialExceptions,
  initialBags,
  publicImages: initialImages,
  initialMasterDefaults,
  masterOptions,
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
  masterOptions: MasterOptions;
}) {
  const [counts, setCounts] = useState(initialCounts);
  const [unused, setUnused] = useState<TokenItem[]>(initialUnused);
  const [exceptions, setExceptions] = useState<TokenItem[]>(initialExceptions);
  const [bags, setBags] = useState<RecentBagRow[]>(initialBags);
  const [publicImages, setPublicImages] =
    useState<ImageOption[]>(initialImages);

  const [tab, setTab] = useState<"qr_control" | "stickers">("qr_control");
  const [showTools, setShowTools] = useState(false);
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);

  // Global Default
  const [globalMode, setGlobalMode] = useState(
    initialMasterDefaults.defaultPublicViewMode
  );
  const [globalImageId, setGlobalImageId] = useState<string | null>(
    initialMasterDefaults.defaultPublicImageId ?? initialImages[0]?.id ?? null
  );
  const [globalRedirectUrl, setGlobalRedirectUrl] = useState(
    initialMasterDefaults.defaultPublicRedirectUrl
  );
  const [globalBrandTitle, setGlobalBrandTitle] = useState(
    initialMasterDefaults.publicBrandTitle
  );
  const [globalFooterNote, setGlobalFooterNote] = useState(
    initialMasterDefaults.publicFooterNote
  );
  const [globalVisibleFields, setGlobalVisibleFields] = useState<
    PublicFieldKey[]
  >(initialMasterDefaults.publicVisibleFields ?? DEFAULT_PUBLIC_FIELDS);
  const [applyToAll, setApplyToAll] = useState(true);
  const [savingGlobal, setSavingGlobal] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  // Bags filter & bulk update
  const [search, setSearch] = useState("");
  const [selectedBagIds, setSelectedBagIds] = useState<Set<string>>(new Set());

  // Unified Outside + Inside Bag Drawer
  const [editingBagRow, setEditingBagRow] = useState<RecentBagRow | null>(null);
  const [bagDetail, setBagDetail] = useState<FullBagDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Outside edit state inside drawer
  const [outMode, setOutMode] = useState("inherit");
  const [outImageId, setOutImageId] = useState<string | null>(null);
  const [outRedirectUrl, setOutRedirectUrl] = useState("");
  const [outActive, setOutActive] = useState(true);
  const [outVisibleFields, setOutVisibleFields] = useState<
    PublicFieldKey[] | null
  >(null);
  const [outNote, setOutNote] = useState("");
  const [showBagFields, setShowBagFields] = useState(false);
  const [savingOutside, setSavingOutside] = useState(false);

  // Inside edit state inside drawer
  const [inQty, setInQty] = useState("1.000");
  const [inSize, setInSize] = useState("");
  const [inKiln, setInKiln] = useState("");
  const [inScreen, setInScreen] = useState("");
  const [inSilo, setInSilo] = useState("");
  const [inShift, setInShift] = useState("");
  const [inLocation, setInLocation] = useState("");
  const [inPackedDate, setInPackedDate] = useState("");
  const [inPackedBy, setInPackedBy] = useState("");
  const [inRemarks, setInRemarks] = useState("");
  const [inQuality, setInQuality] = useState("");
  const [inPurity, setInPurity] = useState("");
  const [inQcBy, setInQcBy] = useState("");
  const [inQcDate, setInQcDate] = useState("");
  const [inQcRemarks, setInQcRemarks] = useState("");
  const [savingInside, setSavingInside] = useState(false);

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
      setGlobalImageId(data.masterDefaults.defaultPublicImageId);
      setGlobalRedirectUrl(data.masterDefaults.defaultPublicRedirectUrl);
      setGlobalBrandTitle(data.masterDefaults.publicBrandTitle);
      setGlobalFooterNote(data.masterDefaults.publicFooterNote);
      setGlobalVisibleFields(
        data.masterDefaults.publicVisibleFields ?? DEFAULT_PUBLIC_FIELDS
      );
    }
  }

  async function uploadPublicImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setNotice(null);
    setUploadingImage(true);
    try {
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
      if (editingBagRow) {
        setOutImageId(data.image.id);
      }
      setNotice(
        `Uploaded "${data.image.label}". Click "Apply to All Bags" or save on a bag to publish it.`
      );
    } finally {
      setUploadingImage(false);
    }
  }

  async function deletePublicImage(img: ImageOption) {
    if (
      !window.confirm(
        `Delete uploaded image "${img.label}" permanently from storage? Any bags using it will fall back to the default showcase image.`
      )
    ) {
      return;
    }
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/images/${encodeURIComponent(img.id)}`, {
      method: "DELETE",
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "Failed to delete image.");
      return;
    }
    if (outImageId === img.id) setOutImageId(null);
    setNotice(`Deleted "${img.label}".`);
    await reloadData();
  }

  async function saveGlobalDefaults(applyToAllBags: boolean) {
    setError(null);
    setNotice(null);
    setSavingGlobal(true);
    try {
      const res = await fetch("/api/master", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          defaultPublicViewMode: globalMode,
          defaultPublicImageId: globalImageId || null,
          defaultPublicRedirectUrl: globalRedirectUrl,
          publicBrandTitle: globalBrandTitle,
          publicFooterNote: globalFooterNote,
          publicVisibleFields: globalVisibleFields,
          applyToAllBags,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to save global default.");
        return;
      }
      setNotice(
        applyToAllBags
          ? `Applied "${MODE_LABELS[globalMode] ?? globalMode}" to ALL ${bags.length} bag(s) and saved as global default.`
          : `Saved global default (${MODE_LABELS[globalMode] ?? globalMode}) for all inherited & new bags.`
      );
      await reloadData();
    } finally {
      setSavingGlobal(false);
    }
  }

  async function handleBulkModeApply(nextMode: string) {
    if (selectedBagIds.size === 0) return;
    setError(null);
    setNotice(null);
    const res = await fetch("/api/barcodes", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "bulkUpdatePublicView",
        bagIds: Array.from(selectedBagIds),
        publicViewMode: nextMode,
        publicImageId: nextMode === "inherit" ? null : globalImageId,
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
      `Updated ${data.updatedCount} selected bag(s) to "${MODE_LABELS[nextMode] ?? nextMode}".`
    );
    await reloadData();
  }

  async function openBagEditor(row: RecentBagRow) {
    setError(null);
    setEditingBagRow(row);
    setBagDetail(null);
    setLoadingDetail(true);

    setOutMode(row.publicViewMode);
    setOutImageId(row.publicImageId);
    setOutRedirectUrl(row.publicRedirectUrl || "");
    setOutActive(row.isActive);
    setOutVisibleFields(null);
    setOutNote(row.publicNote || "");
    setShowBagFields(Boolean(row.publicNote));

    try {
      const res = await fetch(
        `/api/barcodes?q=${encodeURIComponent(row.barcodeNo)}`
      );
      const data = (await res.json()) as { bag?: FullBagDetail | null };
      if (data.bag) {
        const b = data.bag;
        setBagDetail(b);
        setOutMode(b.rawPublicViewMode);
        setOutImageId(b.publicImage?.id ?? row.publicImageId);
        setOutRedirectUrl(b.publicRedirectUrl || "");
        setOutActive(b.isActive);
        setOutVisibleFields(b.publicVisibleFields ?? null);
        setOutNote(b.publicNote || "");
        setShowBagFields(Boolean(b.publicVisibleFields || b.publicNote));

        setInQty(b.qty.toFixed(3));
        setInSize(b.size);
        setInKiln(b.kiln);
        setInScreen(b.screen);
        setInSilo(b.silo);
        setInShift(b.shift);
        setInLocation(b.location);
        setInPackedDate(b.packedDate);
        setInPackedBy(b.packedBy);
        setInRemarks(b.remarks);
        setInQuality(b.quality);
        setInPurity(b.qcPurity != null ? String(b.qcPurity) : "");
        setInQcBy(b.qcBy);
        setInQcDate(b.qcDate);
        setInQcRemarks(b.qcRemarks);
      }
    } finally {
      setLoadingDetail(false);
    }
  }

  async function saveDrawerOutside() {
    if (!editingBagRow) return;
    setError(null);
    setNotice(null);
    setSavingOutside(true);
    try {
      const res = await fetch("/api/barcodes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "updateBagPublicView",
          bagId: editingBagRow.id,
          publicViewMode: outMode,
          publicImageId: outImageId,
          publicRedirectUrl: outRedirectUrl,
          publicVisibleFields: outVisibleFields,
          publicNote: outNote,
          isActive: outActive,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to update outside QR settings.");
        return;
      }
      setNotice(`Saved Outside QR view for bag ${editingBagRow.barcodeNo}.`);
      await reloadData();
    } finally {
      setSavingOutside(false);
    }
  }

  async function saveDrawerInside(e: React.FormEvent) {
    e.preventDefault();
    if (!editingBagRow) return;
    setError(null);
    setNotice(null);
    setSavingInside(true);
    try {
      const res = await fetch("/api/barcodes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "updateBagInternal",
          bagId: editingBagRow.id,
          qty: Number(inQty),
          size: inSize,
          kiln: inKiln,
          screen: inScreen,
          silo: inSilo,
          shift: inShift,
          location: inLocation,
          packedDate: inPackedDate,
          packedBy: inPackedBy,
          remarks: inRemarks,
          quality: inQuality,
          qcPurity: inPurity === "" ? null : Number(inPurity),
          qcBy: inQcBy,
          qcDate: inQcDate,
          qcRemarks: inQcRemarks,
        }),
      });
      const data = (await res.json()) as {
        bag?: FullBagDetail;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to save inside bag details.");
        return;
      }
      if (data.bag) setBagDetail(data.bag);
      setNotice(`Saved Inside factory details for bag ${editingBagRow.barcodeNo}.`);
      await reloadData();
    } finally {
      setSavingInside(false);
    }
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
  const filteredBags = bags.filter((b) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [b.barcodeNo, b.size, b.lot, b.quality, b.dispatchStatus]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });
  const allChecked =
    filteredBags.length > 0 &&
    filteredBags.every((b) => selectedBagIds.has(b.id));

  const effectivePreviewMode = outMode === "inherit" ? globalMode : outMode;
  const effectivePreviewImageId = outImageId ?? globalImageId;
  const effectivePreviewImage = publicImages.find(
    (im) => im.id === effectivePreviewImageId
  );
  const isLocked = Boolean(bagDetail?.dispatchInfo);

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <PageHeader
          eyebrow="QR & Barcode Studio"
          title="Public QR Screens, Photos & Bag Editor"
          description="Control what outsiders see on phone scans, edit internal bag details side-by-side, or print dual stickers."
          actions={
            <button
              type="button"
              onClick={() => setCreateDrawerOpen(true)}
              className={ui.btnTeal}
            >
              <Plus className="h-3.5 w-3.5" />
              Create QR &amp; Barcodes
            </button>
          }
        />
      </div>

      {/* Compact KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4 print:hidden">
        <KpiCard
          label="Total Created Stickers"
          value={counts.total}
          tone="zinc"
          icon={<Layers className="h-4 w-4" />}
        />
        <KpiCard
          label="Unused Stickers Ready"
          value={counts.unused}
          sublabel="Click to print stickers"
          tone="emerald"
          icon={<CheckCircle2 className="h-4 w-4" />}
          onClick={() => setTab("stickers")}
        />
        <KpiCard
          label="Packed Bags Active"
          value={counts.used}
          sublabel="Click to edit Outside & Inside"
          tone="teal"
          icon={<Barcode className="h-4 w-4" />}
          onClick={() => setTab("qr_control")}
        />
        <KpiCard
          label="Damaged / Cancelled"
          value={counts.damaged + counts.cancelled}
          sublabel="View exceptions & lookup"
          tone="rose"
          icon={<AlertOctagon className="h-4 w-4" />}
          onClick={() => {
            setTab("stickers");
            setShowTools(true);
          }}
        />
      </div>

      {/* Clean 2-Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="grid w-full grid-cols-2 rounded-xl border border-zinc-200 bg-white p-1 sm:inline-flex sm:w-auto">
          {(
            [
              ["qr_control", `Public QR & Bags (${bags.length})`],
              ["stickers", `Stickers (${counts.unused} ready)`],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`rounded-lg px-2.5 py-2 text-[11px] font-semibold transition sm:px-4 sm:py-1.5 sm:text-xs ${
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
          {/* Crystal-Clear Company QR Screen Builder + Live Phone Preview */}
          <SurfaceCard
            title="What Customers See When Scanning a QR Code"
            subtitle="Step 1: Pick screen style • Step 2: Customize • Watch the live phone preview on the right"
          >
            <div className="grid gap-6 lg:grid-cols-[1.45fr_0.95fr] lg:items-start">
              {/* Left: Step-by-step clean controls */}
              <div className="space-y-5">
                <div>
                  <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    1. Pick What Appears on Phone Screen
                  </div>
                  <ModeChoiceGrid
                    mode={globalMode}
                    redirectUrl={globalRedirectUrl}
                    onSelectMode={setGlobalMode}
                    onChangeRedirectUrl={setGlobalRedirectUrl}
                  />
                </div>

                {(globalMode === "image_only" ||
                  globalMode === "image_and_card") && (
                  <div className="border-t border-zinc-100 pt-4">
                    <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                      2. Pick or Upload Your Photo
                    </div>
                    <ImageGalleryPicker
                      images={publicImages}
                      selectedId={globalImageId}
                      uploading={uploadingImage}
                      onSelect={(id) => setGlobalImageId(id)}
                      onUpload={uploadPublicImage}
                      onDelete={deletePublicImage}
                    />
                  </div>
                )}

                {(globalMode === "customer_card" ||
                  globalMode === "image_and_card") && (
                  <div className="space-y-3 border-t border-zinc-100 pt-4">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                      {globalMode === "image_and_card" ? "3." : "2."} Your
                      Company Name &amp; Bag Details to Show
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className={ui.label}>Company Header Name</label>
                        <input
                          type="text"
                          value={globalBrandTitle}
                          onChange={(e) => setGlobalBrandTitle(e.target.value)}
                          placeholder="e.g. EASTERNBULK • QUICKLIME"
                          className={ui.input}
                        />
                      </div>
                      <div>
                        <label className={ui.label}>
                          Bottom Tagline / Helpline
                        </label>
                        <input
                          type="text"
                          value={globalFooterNote}
                          onChange={(e) => setGlobalFooterNote(e.target.value)}
                          placeholder="e.g. EasternBulk Lime Products Private Limited"
                          className={ui.input}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="mb-1.5 text-[11px] font-medium text-zinc-600">
                        Check only the items customers should see:
                      </div>
                      <PublicFieldsChecklist
                        selected={globalVisibleFields}
                        onChange={setGlobalVisibleFields}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-4">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-700">
                    <input
                      type="checkbox"
                      checked={applyToAll}
                      onChange={(e) => setApplyToAll(e.target.checked)}
                      className="h-4 w-4 accent-teal-700"
                    />
                    Apply this to all {bags.length} existing bags right now
                  </label>
                  <button
                    type="button"
                    disabled={savingGlobal}
                    onClick={() => void saveGlobalDefaults(applyToAll)}
                    className={`${ui.btnTeal} w-full sm:w-auto`}
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingGlobal
                      ? "Saving..."
                      : applyToAll
                        ? `Apply to All ${bags.length} Bags`
                        : "Save for Future Bags Only"}
                  </button>
                </div>
              </div>

              {/* Right: Live Phone Preview */}
              <PhoneQrPreview
                mode={globalMode}
                image={publicImages.find((im) => im.id === globalImageId)}
                brandTitle={globalBrandTitle}
                footerNote={globalFooterNote}
                visibleFields={globalVisibleFields}
                redirectUrl={globalRedirectUrl}
                sampleBag={bags[0]}
              />
            </div>
          </SurfaceCard>

          {/* Clean Bag List Table */}
          <SurfaceCard
            title={`All Bags (${filteredBags.length})`}
            subtitle="Click Edit Outside & Inside on any bag to customize its QR view or fix factory/lab fields"
            action={
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-400" />
                <input
                  type="text"
                  placeholder="Search bag #, size, lot..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className={`${ui.input} pl-8`}
                />
              </div>
            }
          >
            {selectedBagIds.size > 0 && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-teal-950">
                  {selectedBagIds.size} bag(s) selected — change Outside QR for
                  all:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleBulkModeApply("inherit")}
                    className={ui.btnSecondary}
                  >
                    Use Company Default
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleBulkModeApply("image_only")}
                    className={ui.btnSecondary}
                  >
                    Only a Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleBulkModeApply("customer_card")}
                    className={ui.btnSecondary}
                  >
                    Bag Info Card
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleBulkModeApply("image_and_card")}
                    className={ui.btnTeal}
                  >
                    Photo + Info Card
                  </button>
                </div>
              </div>
            )}

            {/* Mobile Card List */}
            <div className="space-y-2.5 md:hidden">
              {filteredBags.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-200 py-8 text-center text-xs text-zinc-400">
                  No bags packed yet. Create stickers and log a packing batch
                  to manage them here.
                </div>
              ) : (
                filteredBags.map((b) => {
                  const effectiveMode =
                    b.publicViewMode === "inherit"
                      ? globalMode
                      : b.publicViewMode;
                  const effectiveImg = publicImages.find(
                    (im) => im.id === (b.publicImageId ?? globalImageId)
                  );
                  return (
                    <div
                      key={b.id}
                      className="space-y-2.5 rounded-2xl border border-zinc-200/85 bg-zinc-50/40 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={selectedBagIds.has(b.id)}
                            onChange={(e) => {
                              const next = new Set(selectedBagIds);
                              if (e.target.checked) next.add(b.id);
                              else next.delete(b.id);
                              setSelectedBagIds(next);
                            }}
                            className="mt-1 h-4 w-4 accent-teal-700"
                          />
                          <div>
                            <div className="font-mono text-sm font-bold text-zinc-950">
                              {b.barcodeNo}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {b.size} • {b.qty.toFixed(3)} MT •{" "}
                              {fmtDateGB(b.packedDate)}
                            </div>
                          </div>
                        </label>
                        {!b.isActive ? (
                          <StatusBadge tone="rose">QR Paused</StatusBadge>
                        ) : (
                          <StatusBadge
                            tone={
                              b.publicViewMode === "inherit" ? "zinc" : "teal"
                            }
                          >
                            {MODE_LABELS[effectiveMode] ?? effectiveMode}
                          </StatusBadge>
                        )}
                      </div>

                      {(effectiveMode === "image_only" ||
                        effectiveMode === "image_and_card") &&
                        effectiveImg && (
                          <div className="flex items-center gap-2 rounded-xl border border-zinc-200/70 bg-white px-2.5 py-1.5 text-[11px] text-zinc-600">
                            <img
                              src={`/api/images/${encodeURIComponent(effectiveImg.id)}/file`}
                              alt=""
                              className="h-6 w-6 rounded border border-zinc-200 object-cover"
                            />
                            <span className="truncate">{effectiveImg.label}</span>
                          </div>
                        )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(() => {
                          const qcInfo = getBagQcDisplay(b);
                          return (
                            <StatusBadge tone={qcInfo.tone}>
                              {b.qualityApproved && b.qcPurity != null
                                ? `${qcInfo.label} • ${b.qcPurity}%`
                                : qcInfo.label}
                            </StatusBadge>
                          );
                        })()}
                        <StatusBadge
                          tone={
                            b.dispatchStatus === "DISPATCHED"
                              ? "zinc"
                              : b.dispatchStatus === "PENDING DISPATCH QC"
                                ? "amber"
                                : "teal"
                          }
                        >
                          {b.dispatchStatus}
                        </StatusBadge>
                        <span className="font-mono text-[10px] text-zinc-400">
                          {b.lot}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => void openBagEditor(b)}
                          className="col-span-3 inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit Outside &amp; Inside
                        </button>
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
                          className="col-span-2 inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700"
                        >
                          <Printer className="h-3 w-3" />
                          Print Label
                        </button>
                        <a
                          href={`/q/${b.qrToken}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Test
                        </a>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-zinc-200">
                    <th className={ui.th}>
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedBagIds(
                              new Set(filteredBags.map((b) => b.id))
                            );
                          } else {
                            setSelectedBagIds(new Set());
                          }
                        }}
                        className="h-4 w-4 accent-teal-700"
                      />
                    </th>
                    <th className={ui.th}>Bag &amp; Spec</th>
                    <th className={ui.th}>Outside (QR Shows)</th>
                    <th className={ui.th}>Inside (Lab &amp; Stock)</th>
                    <th className={ui.th}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBags.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-10 text-center text-xs text-zinc-400"
                      >
                        No bags packed yet. Create stickers and log a packing
                        batch to manage them here.
                      </td>
                    </tr>
                  ) : (
                    filteredBags.map((b) => {
                      const effectiveMode =
                        b.publicViewMode === "inherit"
                          ? globalMode
                          : b.publicViewMode;
                      const effectiveImg = publicImages.find(
                        (im) => im.id === (b.publicImageId ?? globalImageId)
                      );
                      return (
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
                          <td className={ui.td}>
                            <div className="font-mono text-sm font-bold text-zinc-950">
                              {b.barcodeNo}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {b.size} • {b.qty.toFixed(3)} MT •{" "}
                              {fmtDateGB(b.packedDate)}
                            </div>
                          </td>
                          <td className={ui.td}>
                            {!b.isActive ? (
                              <StatusBadge tone="rose">QR Paused</StatusBadge>
                            ) : (
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <StatusBadge
                                    tone={
                                      b.publicViewMode === "inherit"
                                        ? "zinc"
                                        : "teal"
                                    }
                                  >
                                    {b.publicViewMode === "inherit"
                                      ? `Default (${MODE_LABELS[effectiveMode] ?? effectiveMode})`
                                      : `Custom: ${MODE_LABELS[effectiveMode] ?? effectiveMode}`}
                                  </StatusBadge>
                                </div>
                                {(effectiveMode === "image_only" ||
                                  effectiveMode === "image_and_card") &&
                                  effectiveImg && (
                                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                                      <img
                                        src={`/api/images/${encodeURIComponent(effectiveImg.id)}/file`}
                                        alt=""
                                        className="h-5 w-5 rounded border border-zinc-200 object-cover"
                                      />
                                      <span className="max-w-[140px] truncate">
                                        {effectiveImg.label}
                                      </span>
                                    </div>
                                  )}
                              </div>
                            )}
                          </td>
                          <td className={ui.td}>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {(() => {
                                const qcInfo = getBagQcDisplay(b);
                                return (
                                  <StatusBadge tone={qcInfo.tone}>
                                    {b.qualityApproved && b.qcPurity != null
                                      ? `${qcInfo.label} • ${b.qcPurity}%`
                                      : qcInfo.label}
                                  </StatusBadge>
                                );
                              })()}
                              <StatusBadge
                                tone={
                                  b.dispatchStatus === "DISPATCHED"
                                    ? "zinc"
                                    : b.dispatchStatus === "PENDING DISPATCH QC"
                                      ? "amber"
                                      : "teal"
                                }
                              >
                                {b.dispatchStatus}
                              </StatusBadge>
                            </div>
                            <div className="mt-1 font-mono text-[10px] text-zinc-400">
                              {b.lot}
                            </div>
                          </td>
                          <td className={ui.td}>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void openBagEditor(b)}
                                className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                              >
                                <Pencil className="h-3 w-3" />
                                Edit Outside &amp; Inside
                              </button>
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
                                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                              >
                                <Printer className="h-3 w-3" />
                                Print
                              </button>
                              <a
                                href={`/q/${b.qrToken}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Test
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </SurfaceCard>
        </div>
      )}

      {tab === "stickers" && (
        <div className="space-y-5">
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
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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

          {/* Compact Collapsible Sticker Exceptions & Lookup */}
          <div className="rounded-2xl border border-zinc-200 bg-white print:hidden">
            <button
              type="button"
              onClick={() => setShowTools((v) => !v)}
              className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left sm:px-5 sm:py-3.5"
            >
              <div>
                <div className="text-xs font-semibold text-zinc-900">
                  More Sticker Tools (Damaged / Cancelled Exceptions &amp; Lookup)
                </div>
                <div className="text-[11px] text-zinc-500">
                  Retire damaged labels, restore codes, or check any sticker status
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 text-zinc-500 transition ${
                  showTools ? "rotate-180" : ""
                }`}
              />
            </button>

            {showTools && (
              <div className="grid gap-6 border-t border-zinc-100 p-3.5 sm:p-5 lg:grid-cols-2">
                <div>
                  <h4 className="text-xs font-semibold text-zinc-900">
                    Sticker Exceptions
                  </h4>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    Retire damaged/lost labels or restore unused pool codes
                  </p>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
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
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleException("markException")}
                      className={ui.btnDanger}
                    >
                      Mark Exception
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleException("restoreUnused")}
                      className={ui.btnSecondary}
                    >
                      Restore to Unused
                    </button>
                  </div>
                  {exceptions.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {exceptions.slice(0, 12).map((ex) => (
                        <StatusBadge key={ex.id} tone="rose">
                          {ex.barcodeNo} ({ex.status})
                        </StatusBadge>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-zinc-900">
                    Quick Sticker Lookup
                  </h4>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    Check sticker status or open bag label
                  </p>
                  <form onSubmit={handleLookup} className="mt-3 flex gap-2">
                    <input
                      type="text"
                      placeholder="Enter barcode number (e.g. 00001)"
                      value={lookupInput}
                      onChange={(e) => setLookupInput(e.target.value)}
                      className={`${ui.input} min-w-0 flex-1 font-mono`}
                    />
                    <button type="submit" className={`${ui.btnPrimary} shrink-0`}>
                      <Search className="h-3.5 w-3.5" />
                      Lookup
                    </button>
                  </form>
                  {lookupResult && (
                    <div className="mt-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs">
                      {lookupResult.bag ? (
                        <div className="space-y-2">
                          <div className="font-mono font-bold text-zinc-950">
                            Bag {lookupResult.bag.barcodeNo} •{" "}
                            {lookupResult.bag.allocationStatus}
                          </div>
                          <div className="text-zinc-600">
                            Lot: {lookupResult.bag.lot} •{" "}
                            {lookupResult.bag.size} •{" "}
                            {lookupResult.bag.qty.toFixed(3)} MT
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
                        <div>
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
                        <div className="text-rose-700">
                          Barcode not found in pool.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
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
            sticker gets a sequential barcode (next after{" "}
            <code className="font-mono">
              {unused[0]?.barcodeNo || "current sequence"}
            </code>
            ) and a dynamic QR link whose outside screen you can edit anytime.
          </div>

          <button
            type="button"
            onClick={() => void handleGenerate()}
            className={`${ui.btnTeal} w-full py-2.5`}
          >
            <Plus className="h-4 w-4" />
            Generate {genCount} Stickers &amp; View Sheet
          </button>
        </div>
      </SlideDrawer>

      {/* Unified Outside + Inside Bag Studio Drawer */}
      <SlideDrawer
        open={Boolean(editingBagRow)}
        onClose={() => {
          setEditingBagRow(null);
          setBagDetail(null);
        }}
        title={
          editingBagRow
            ? `Bag ${editingBagRow.barcodeNo} — Edit Outside & Inside`
            : "Bag Editor"
        }
        subtitle="Left: what outsiders see on phone QR scan • Right: internal factory & lab details"
        widthClass="max-w-4xl"
      >
        {editingBagRow && (
          <div className="grid gap-6 lg:grid-cols-2">
            {/* LEFT COLUMN: OUTSIDE */}
            <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-3.5 sm:p-4">
              <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-2.5">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-700">
                    Outside (Public QR Screen)
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Shown to customers &amp; outsiders without login
                  </div>
                </div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800">
                  <input
                    type="checkbox"
                    checked={outActive}
                    onChange={(e) => setOutActive(e.target.checked)}
                    className="h-4 w-4 accent-teal-700"
                  />
                  QR On
                </label>
              </div>

              <div className="flex rounded-xl border border-zinc-200 bg-zinc-50 p-1">
                <button
                  type="button"
                  onClick={() => setOutMode("inherit")}
                  className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    outMode === "inherit"
                      ? "bg-zinc-900 text-white"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  Use Company Default
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (outMode === "inherit") setOutMode(globalMode);
                  }}
                  className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    outMode !== "inherit"
                      ? "bg-teal-700 text-white"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  Custom for This Bag
                </button>
              </div>

              {outMode === "inherit" ? (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] text-zinc-600">
                  Following your company setting above (
                  <strong>
                    {MODE_LABELS[globalMode] ?? globalMode}
                  </strong>
                  ). Switch to <strong>Custom for This Bag</strong> if you want
                  only this bag to look different.
                </div>
              ) : (
                <ModeChoiceGrid
                  mode={outMode}
                  redirectUrl={outRedirectUrl}
                  onSelectMode={setOutMode}
                  onChangeRedirectUrl={setOutRedirectUrl}
                />
              )}

              {(effectivePreviewMode === "image_only" ||
                effectivePreviewMode === "image_and_card") &&
                outMode !== "inherit" && (
                  <ImageGalleryPicker
                    images={publicImages}
                    selectedId={outImageId}
                    uploading={uploadingImage}
                    onSelect={(id) => setOutImageId(id)}
                    onUpload={uploadPublicImage}
                    onDelete={deletePublicImage}
                    allowUseDefaultOption
                  />
                )}

              {/* Collapsible Per-Bag Field & Message Customization */}
              {(effectivePreviewMode === "customer_card" ||
                effectivePreviewMode === "image_and_card") && (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50/70">
                  <button
                    type="button"
                    onClick={() => setShowBagFields((v) => !v)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left"
                  >
                    <div>
                      <div className="text-[11px] font-semibold text-zinc-900">
                        Visible Fields &amp; Customer Note
                      </div>
                      <div className="text-[10px] text-zinc-500">
                        {outVisibleFields
                          ? `Custom: ${outVisibleFields.length} field(s) selected`
                          : "Using company field checklist"}
                        {outNote.trim() ? " • Custom note attached" : ""}
                      </div>
                    </div>
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-zinc-500 transition ${
                        showBagFields ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {showBagFields && (
                    <div className="space-y-3 border-t border-zinc-200 p-3">
                      <div>
                        <label className={ui.label}>
                          Custom Message Shown to Outsiders (Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={280}
                          value={outNote}
                          onChange={(e) => setOutNote(e.target.value)}
                          placeholder="e.g. Store in dry place • Use PPE during unloading"
                          className={ui.input}
                        />
                      </div>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-zinc-700">
                            Which Card Details to Show
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setOutVisibleFields(
                                outVisibleFields
                                  ? null
                                  : [...globalVisibleFields]
                              )
                            }
                            className="text-[11px] font-semibold text-teal-700 hover:underline"
                          >
                            {outVisibleFields
                              ? "Use Company Checklist"
                              : "Customize for This Bag"}
                          </button>
                        </div>
                        {outVisibleFields && (
                          <PublicFieldsChecklist
                            selected={outVisibleFields}
                            onChange={setOutVisibleFields}
                          />
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Live Phone Preview */}
              <PhoneQrPreview
                mode={effectivePreviewMode}
                image={effectivePreviewImage}
                brandTitle={globalBrandTitle}
                footerNote={globalFooterNote}
                visibleFields={outVisibleFields ?? globalVisibleFields}
                customNote={outNote}
                redirectUrl={outRedirectUrl || globalRedirectUrl}
                isActive={outActive}
                sampleBag={editingBagRow}
                liveQrHref={`/q/${editingBagRow.qrToken}`}
              />

              <button
                type="button"
                disabled={savingOutside}
                onClick={() => void saveDrawerOutside()}
                className={`${ui.btnTeal} w-full`}
              >
                <Save className="h-3.5 w-3.5" />
                {savingOutside ? "Saving..." : "Save Outside QR View"}
              </button>
            </div>

            {/* RIGHT COLUMN: INSIDE */}
            <form
              onSubmit={saveDrawerInside}
              className="space-y-4 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-2.5">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-teal-800">
                    Inside (Factory &amp; Lab Details)
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Shown only to signed-in staff on Scanner &amp; Stock
                  </div>
                </div>
                <Link
                  href={`/scanner?code=${encodeURIComponent(editingBagRow.barcodeNo)}`}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline"
                >
                  Full Trace
                  <ScanLine className="h-3 w-3" />
                </Link>
              </div>

              {loadingDetail ? (
                <div className="py-12 text-center text-xs text-zinc-500">
                  Loading internal bag record...
                </div>
              ) : (
                <>
                  {isLocked && bagDetail?.dispatchInfo && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <div>
                        Assigned to{" "}
                        <strong>{bagDetail.dispatchInfo.vehicle}</strong> (
                        {bagDetail.dispatchInfo.poNumber}). Weight, Size &amp;
                        Quality Grade are locked to protect dispatch totals.
                      </div>
                    </div>
                  )}

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className={ui.label}>Net Weight (MT)</label>
                      <input
                        type="number"
                        step="0.001"
                        min={0.6}
                        max={1.4}
                        disabled={isLocked}
                        value={inQty}
                        onChange={(e) => setInQty(e.target.value)}
                        className={`${ui.input} font-mono`}
                      />
                    </div>
                    <div>
                      <label className={ui.label}>Size</label>
                      <select
                        disabled={isLocked}
                        value={inSize}
                        onChange={(e) => setInSize(e.target.value)}
                        className={ui.select}
                      >
                        {masterOptions.sizes.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={ui.label}>Kiln</label>
                      <select
                        disabled={isLocked}
                        value={inKiln}
                        onChange={(e) => setInKiln(e.target.value)}
                        className={ui.select}
                      >
                        {masterOptions.kilns.map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={ui.label}>Screen</label>
                      <select
                        disabled={isLocked}
                        value={inScreen}
                        onChange={(e) => setInScreen(e.target.value)}
                        className={ui.select}
                      >
                        {masterOptions.screens.map((sc) => (
                          <option key={sc} value={sc}>
                            {sc}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={ui.label}>Silo</label>
                      <select
                        disabled={isLocked}
                        value={inSilo}
                        onChange={(e) => setInSilo(e.target.value)}
                        className={ui.select}
                      >
                        {masterOptions.silos.map((sl) => (
                          <option key={sl} value={sl}>
                            {sl}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={ui.label}>Shift</label>
                      <select
                        disabled={isLocked}
                        value={inShift}
                        onChange={(e) => setInShift(e.target.value)}
                        className={ui.select}
                      >
                        {!masterOptions.shifts.includes(inShift) && inShift && (
                          <option value={inShift}>{inShift}</option>
                        )}
                        {masterOptions.shifts.map((sh) => (
                          <option key={sh} value={sh}>
                            {sh}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={ui.label}>Storage Location</label>
                      <select
                        value={inLocation}
                        onChange={(e) => setInLocation(e.target.value)}
                        className={ui.select}
                      >
                        {masterOptions.locations.map((loc) => (
                          <option key={loc} value={loc}>
                            {loc}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={ui.label}>Packed Date</label>
                      <input
                        type="date"
                        disabled={isLocked}
                        value={inPackedDate}
                        onChange={(e) => setInPackedDate(e.target.value)}
                        className={ui.input}
                      />
                    </div>
                    <div>
                      <label className={ui.label}>Packed By</label>
                      <input
                        type="text"
                        list="packer-options"
                        value={inPackedBy}
                        onChange={(e) => setInPackedBy(e.target.value)}
                        className={ui.input}
                      />
                      <datalist id="packer-options">
                        {masterOptions.packingTeam.map((n) => (
                          <option key={n} value={n} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className={ui.label}>Packing Remarks</label>
                      <input
                        type="text"
                        value={inRemarks}
                        onChange={(e) => setInRemarks(e.target.value)}
                        placeholder="Optional plant notes"
                        className={ui.input}
                      />
                    </div>
                  </div>

                  <div className="border-t border-zinc-200 pt-3">
                    <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-600">
                      Lab Quality Details
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className={ui.label}>Quality Grade</label>
                        <select
                          disabled={isLocked}
                          value={inQuality}
                          onChange={(e) => setInQuality(e.target.value)}
                          className={ui.select}
                        >
                          <option value="Pending QC">Pending QC</option>
                          <option value={QC_REJECTED_LABEL}>
                            {QC_REJECTED_LABEL}
                          </option>
                          {masterOptions.qualities.map((q) => (
                            <option key={q} value={q}>
                              {q}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={ui.label}>Tested CaO Purity (%)</label>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          max={100}
                          disabled={
                            isLocked ||
                            inQuality === "Pending QC" ||
                            inQuality === QC_REJECTED_LABEL
                          }
                          value={inPurity}
                          onChange={(e) => setInPurity(e.target.value)}
                          placeholder="e.g. 94.2"
                          className={`${ui.input} font-mono`}
                        />
                      </div>
                      <div>
                        <label className={ui.label}>QC Controller</label>
                        <input
                          type="text"
                          list="qc-options"
                          value={inQcBy}
                          onChange={(e) => setInQcBy(e.target.value)}
                          className={ui.input}
                        />
                        <datalist id="qc-options">
                          {masterOptions.qualityTeam.map((n) => (
                            <option key={n} value={n} />
                          ))}
                        </datalist>
                      </div>
                      <div>
                        <label className={ui.label}>QC Date</label>
                        <input
                          type="date"
                          value={inQcDate}
                          onChange={(e) => setInQcDate(e.target.value)}
                          className={ui.input}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className={ui.label}>QC Remarks</label>
                        <input
                          type="text"
                          value={inQcRemarks}
                          onChange={(e) => setInQcRemarks(e.target.value)}
                          className={ui.input}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={savingInside}
                      className={`${ui.btnPrimary} flex-1`}
                    >
                      <Save className="h-3.5 w-3.5" />
                      {savingInside ? "Saving..." : "Save Inside Changes"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setLabelBag({
                          barcodeNo: editingBagRow.barcodeNo,
                          qrToken: editingBagRow.qrToken,
                          manufacturingDate: editingBagRow.packedDate,
                          packedDate: editingBagRow.packedDate,
                          size: editingBagRow.size,
                          qty: editingBagRow.qty,
                          quality: editingBagRow.quality,
                          qualityApproved: editingBagRow.qualityApproved,
                        })
                      }
                      className={ui.btnSecondary}
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print Label
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        )}
      </SlideDrawer>

      <BagLabelModal bag={labelBag} onClose={() => setLabelBag(null)} />
    </div>
  );
}
