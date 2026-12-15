import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { hashClientIp, signPublicImageToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  fmtDateGB,
  parsePublicFieldsJson,
  type PublicFieldKey,
} from "@/lib/quicklime";
import { getMasterSnapshot } from "@/lib/quicklime-server";
import { ensureSeeded } from "@/lib/seed";

export const metadata: Metadata = {
  title: "Quicklime Product Verification",
  robots: { index: false, follow: false },
};

async function PublicQrContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  await ensureSeeded();

  const { token } = await params;
  const [master, bag, preGenerated] = await Promise.all([
    getMasterSnapshot(),
    prisma.bag.findUnique({
      where: { qrToken: token },
      include: { publicImage: true },
    }),
    prisma.barcodeToken.findUnique({
      where: { qrToken: token },
    }),
  ]);

  const headerList = await headers();
  const rawIp =
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    headerList.get("x-real-ip") ??
    null;
  const userAgent = (headerList.get("user-agent") ?? "").slice(0, 180);

  if (!bag) {
    if (preGenerated) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-[#f4f5f7] p-4">
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-sm">
            <div className="border-b border-zinc-100 bg-zinc-950 px-6 py-5 text-white">
              <div className="mb-3 inline-block rounded-xl bg-white px-3 py-1.5 shadow-xs">
                <img
                  src="/easternbulk-logo.png"
                  alt="EasternBulk Lime Products Private Limited"
                  className="h-7 w-auto object-contain"
                />
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-teal-400">
                {master.publicBrandTitle || "EASTERNBULK • QUICKLIME"}
              </div>
              <div className="mt-1 font-mono text-xl font-bold tracking-tight">
                Bag {preGenerated.barcodeNo}
              </div>
              <div className="text-xs text-zinc-400">
                Customer Product Verification
              </div>
            </div>
            <div className="p-6">
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-900">
                Sticker {preGenerated.barcodeNo} is valid ({preGenerated.status}
                ), and packing details are not yet published.
              </div>
            </div>
          </div>
        </main>
      );
    }

    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f5f7] p-6">
        <div className="w-full max-w-sm rounded-3xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-3 h-11 w-11 rounded-2xl bg-zinc-100" />
          <h1 className="text-base font-semibold text-zinc-900">
            Content Unavailable
          </h1>
          <p className="mt-1.5 text-sm text-zinc-500">
            This QR link is inactive or unavailable.
          </p>
        </div>
      </main>
    );
  }

  if (!bag.isActive) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f5f7] p-6">
        <div className="w-full max-w-sm rounded-3xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-base font-semibold text-zinc-900">
            Content Unavailable
          </h1>
          <p className="mt-1.5 text-sm text-zinc-500">
            This QR link is currently disabled.
          </p>
        </div>
      </main>
    );
  }

  const effectiveMode =
    bag.publicViewMode === "inherit"
      ? master.defaultPublicViewMode
      : bag.publicViewMode;

  const targetImageId =
    bag.publicImageId ?? master.defaultPublicImageId ?? null;

  await prisma.scanLog.create({
    data: {
      bagId: bag.id,
      barcodeNo: bag.barcodeNo,
      codeType: "qr",
      viewerRole: "public",
      servedMode: effectiveMode,
      servedImageId:
        effectiveMode === "image_only" || effectiveMode === "image_and_card"
          ? targetImageId
          : null,
      ipHash: hashClientIp(rawIp),
      userAgent,
    },
  });

  if (effectiveMode === "redirect") {
    const dest = (
      bag.publicRedirectUrl || master.defaultPublicRedirectUrl
    ).trim();
    if (/^https?:\/\//i.test(dest)) {
      redirect(dest);
    }
  }

  // Mode 1: Public Image Only (Stealth — zero bag data or text)
  if (effectiveMode === "image_only" && targetImageId) {
    const signed = signPublicImageToken(bag.qrToken, targetImageId);
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f5f7] px-4 py-8">
        <div className="w-full max-w-md overflow-hidden rounded-3xl border border-zinc-200 bg-white p-3 shadow-sm">
          <img
            src={`/api/public-image/${encodeURIComponent(bag.qrToken)}?s=${encodeURIComponent(signed)}`}
            alt="Showcase Visual"
            className="h-auto w-full rounded-2xl object-contain"
          />
        </div>
      </main>
    );
  }

  // Mode 2 & 3: Customer-Safe Digital Verification Pass (with optional Public Image)
  // Strictly excludes internal staff fields: kiln, shift, screen, batchNo, packedBy,
  // qcBy, storage location, shelf-life warnings, PO, truck, weighbridge, or transfers.
  const signed =
    effectiveMode === "image_and_card" && targetImageId
      ? signPublicImageToken(bag.qrToken, targetImageId)
      : null;

  const visibleFields =
    parsePublicFieldsJson(bag.publicVisibleFields) ??
    master.publicVisibleFields;
  const show = new Set<PublicFieldKey>(visibleFields);
  const customNote = bag.publicNote.trim();

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f4f5f7] px-3 py-5 sm:px-4 sm:py-8">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-sm">
        <div className="bg-zinc-950 px-4 py-4 text-white sm:px-6 sm:py-5">
          <div className="mb-3 inline-block rounded-xl bg-white px-3 py-1.5 shadow-xs">
            <img
              src="/easternbulk-logo.png"
              alt="EasternBulk Lime Products Private Limited"
              className="h-7 w-auto object-contain"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-teal-400">
              {master.publicBrandTitle || "EASTERNBULK • QUICKLIME"}
            </span>
            {show.has("quality") && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                  bag.qualityApproved
                    ? "bg-emerald-500/20 text-emerald-300"
                    : bag.quality === "QC Rejected"
                      ? "bg-rose-500/20 text-rose-300"
                      : "bg-amber-500/20 text-amber-300"
                }`}
              >
                {bag.qualityApproved
                  ? "Verified Pass"
                  : bag.quality === "QC Rejected"
                    ? "Quality Hold"
                    : "QC In Progress"}
              </span>
            )}
          </div>
          <h1 className="mt-2 flex items-baseline gap-2 text-lg font-bold tracking-tight">
            {show.has("barcode") ? (
              <>
                <span>Product Bag</span>
                <span className="font-mono text-2xl text-teal-300">
                  {bag.barcodeNo}
                </span>
              </>
            ) : (
              <span>Verified Product Pass</span>
            )}
          </h1>
          <div className="mt-0.5 text-xs text-zinc-400">
            Digital Quality &amp; Origin Pass
          </div>
        </div>

        <div className="space-y-3.5 p-4 sm:space-y-4 sm:p-5">
          {signed && (
            <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-50 p-2">
              <img
                src={`/api/public-image/${encodeURIComponent(bag.qrToken)}?s=${encodeURIComponent(signed)}`}
                alt="Quicklime Showcase"
                className="mx-auto max-h-60 w-auto rounded-xl object-contain"
              />
            </div>
          )}

          {show.has("quality") &&
            (bag.qualityApproved ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-3.5 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                      Quality Certification
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-emerald-950 sm:text-base">
                      QC Approved — {bag.quality}
                    </div>
                  </div>
                  {show.has("purity") && bag.qcPurity != null && (
                    <div className="rounded-xl bg-white px-3 py-1.5 text-right shadow-2xs">
                      <div className="text-[10px] font-medium text-zinc-500">
                        Purity CaO
                      </div>
                      <div className="font-mono text-base font-bold text-emerald-700 sm:text-lg">
                        {bag.qcPurity}%
                      </div>
                    </div>
                  )}
                </div>
                {show.has("mfgDate") && bag.qcDate && (
                  <div className="mt-2 text-xs text-emerald-800">
                    Certified Date: {fmtDateGB(bag.qcDate)}
                  </div>
                )}
              </div>
            ) : bag.quality === "QC Rejected" ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-medium text-rose-900">
                Quality Hold — this bag did not pass quality release and is
                restricted from dispatch.
              </div>
            ) : (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-medium text-amber-900">
                Quality Check Pending — lab certification will appear here once
                released.
              </div>
            ))}

          {(show.has("mfgDate") ||
            show.has("weight") ||
            show.has("size") ||
            show.has("silo") ||
            show.has("lot") ||
            show.has("barcode") ||
            (!show.has("quality") && show.has("purity") && bag.qcPurity != null)) && (
            <div className="grid grid-cols-2 gap-2.5">
              {!show.has("quality") &&
                show.has("purity") &&
                bag.qualityApproved &&
                bag.qcPurity != null && (
                  <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-3">
                    <div className="text-[11px] font-medium text-emerald-700">
                      Purity CaO
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-bold text-emerald-900">
                      {bag.qcPurity}%
                    </div>
                  </div>
                )}
              {show.has("mfgDate") && (
                <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-3">
                  <div className="text-[11px] font-medium text-zinc-500">
                    Manufacturing Date
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-zinc-900">
                    {fmtDateGB(bag.manufacturingDate || bag.packedDate)}
                  </div>
                </div>
              )}
              {show.has("weight") && (
                <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-3">
                  <div className="text-[11px] font-medium text-zinc-500">
                    Net Bag Weight
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-zinc-900">
                    {bag.qty.toFixed(3)} MT
                  </div>
                </div>
              )}
              {show.has("size") && (
                <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-3">
                  <div className="text-[11px] font-medium text-zinc-500">
                    Material Size
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-zinc-900">
                    {bag.size}
                  </div>
                </div>
              )}
              {show.has("silo") && (
                <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-3">
                  <div className="text-[11px] font-medium text-zinc-500">
                    Packed Silo
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-zinc-900">
                    {bag.silo}
                  </div>
                </div>
              )}
              {(show.has("lot") || show.has("barcode")) && (
                <div className="col-span-2 flex items-center justify-between rounded-2xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5">
                  {show.has("lot") && (
                    <div>
                      <div className="text-[11px] font-medium text-zinc-500">
                        Packing Lot Reference
                      </div>
                      <div className="mt-0.5 break-all font-mono text-xs font-semibold text-zinc-900">
                        {bag.packingLot || bag.lot}
                      </div>
                    </div>
                  )}
                  {show.has("barcode") && (
                    <div className={show.has("lot") ? "text-right" : ""}>
                      <div className="text-[11px] font-medium text-zinc-500">
                        Barcode
                      </div>
                      <div className="mt-0.5 font-mono text-xs font-bold text-zinc-900">
                        {bag.barcodeNo}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {customNote && (
            <div className="rounded-2xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-xs font-medium text-teal-950">
              {customNote}
            </div>
          )}

          {master.publicFooterNote.trim() && (
            <div className="border-t border-zinc-100 pt-3 text-center text-[11px] font-medium tracking-wide text-zinc-400">
              {master.publicFooterNote}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

export default function PublicQrPage({ params }: PageProps<"/q/[token]">) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
          <div className="h-96 w-full max-w-md animate-pulse rounded-3xl bg-white" />
        </main>
      }
    >
      <PublicQrContent params={params} />
    </Suspense>
  );
}
