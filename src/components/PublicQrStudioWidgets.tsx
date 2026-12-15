"use client";

import type React from "react";
import { Check, ExternalLink, ImagePlus, QrCode, Trash2 } from "lucide-react";
import {
  PUBLIC_FIELD_OPTIONS,
  fmtDateGB,
  type PublicFieldKey,
} from "@/lib/quicklime";
import { ui } from "@/components/ui";

export interface ImageOption {
  id: string;
  label: string;
  isBuiltIn: boolean;
}

export interface SampleBagPreview {
  barcodeNo: string;
  size: string;
  qty: number;
  quality: string;
  qualityApproved: boolean;
  qcPurity: number | null;
  lot: string;
  packedDate: string;
}

export const SIMPLE_MODE_CARDS = [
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

export const MODE_LABELS: Record<string, string> = {
  inherit: "Following Company Default",
  customer_card: "Bag Info Card",
  image_only: "Only a Photo",
  image_and_card: "Photo + Info Card",
  redirect: "Open a Website",
};

export function ModeChoiceGrid({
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

export function PhoneQrPreview({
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
  sampleBag?: SampleBagPreview;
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

export function ImageGalleryPicker({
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

export function PublicFieldsChecklist({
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
