"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { Download, ExternalLink, Printer, ScanLine, X } from "lucide-react";
import { fmtDateGB } from "@/lib/quicklime";

export interface LabelBagInfo {
  barcodeNo: string;
  qrToken: string;
  manufacturingDate: string;
  packedDate: string;
  size: string;
  qty: number;
  quality: string;
  qualityApproved: boolean;
}

export function BagLabelModal({
  bag,
  onClose,
}: {
  bag: LabelBagInfo | null;
  onClose: () => void;
}) {
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => ""
  );

  if (!bag) return null;

  const originParam = origin ? `&origin=${encodeURIComponent(origin)}` : "";
  const qrSrc = `/api/barcodes/code?type=qr&barcodeNo=${encodeURIComponent(bag.barcodeNo)}${originParam}`;
  const bcSrc = `/api/barcodes/code?type=barcode&barcodeNo=${encodeURIComponent(bag.barcodeNo)}`;
  const qualityText = bag.qualityApproved ? bag.quality : "Pending QC";
  const isLow = qualityText.toLowerCase().includes("low");
  const isPending = !bag.qualityApproved;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[1px] print:static print:bg-white print:p-0">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-auto rounded-3xl border border-zinc-200 bg-white p-6 shadow-2xl print:max-h-none print:max-w-none print:border-0 print:p-0 print:shadow-none">
        <div className="mb-4 flex items-center justify-between print:hidden">
          <div>
            <h2 className="text-base font-bold text-zinc-950">
              Bag Label Studio — Preview &amp; Print
            </h2>
            <p className="text-xs text-zinc-500">
              Barcode {bag.barcodeNo} •{" "}
              {bag.qualityApproved ? "QC Approved" : "QC Pending"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-zinc-200 p-2 text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Printable Dual Label for Jumbo Bag */}
        <div className="rounded-2xl border-2 border-zinc-900 bg-white p-5 text-zinc-950 print:border print:p-4">
          <div className="grid items-center gap-4 border-b border-zinc-200 pb-4 sm:grid-cols-2">
            <div className="text-center sm:text-left">
              <div className="text-xs font-bold uppercase tracking-[0.2em] text-teal-700">
                CHEMEMAN • QUICKLIME DIVISION
              </div>
              <div className="mt-1 text-2xl font-black tracking-tight text-zinc-950">
                QUICKLIME
              </div>
              <div className="mt-0.5 text-[10px] font-semibold tracking-widest text-zinc-500">
                PURE SOLUTIONS. STRONGER TOMORROW.
              </div>
            </div>
            <div className="rounded-xl bg-zinc-950 px-4 py-3 text-center text-white">
              <div className="text-base font-black tracking-wider">
                CHEMEMAN CERTIFIED
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-teal-300">
                Dual-Code Verified Bag Label
              </div>
            </div>
          </div>

          <div className="grid items-center gap-5 py-4 sm:grid-cols-[1.55fr_1px_0.85fr]">
            <div className="text-center sm:text-left">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-600">
                Bag / Barcode No.
              </div>
              <div className="my-1 font-mono text-4xl font-black tracking-widest text-slate-900">
                {bag.barcodeNo}
              </div>
              <img
                src={`${bcSrc}&format=png`}
                alt={`Barcode ${bag.barcodeNo}`}
                className="mx-auto max-h-20 w-auto sm:mx-0"
              />
            </div>

            <div className="hidden h-full bg-slate-900 sm:block" />

            <div className="text-center">
              <img
                src={`${qrSrc}&format=png`}
                alt={`QR ${bag.barcodeNo}`}
                className="mx-auto h-36 w-36"
              />
              <div className="mt-1 text-xs font-extrabold text-slate-900">
                Scan for Bag Details
              </div>
              <div className="text-[11px] text-slate-500">
                (Customer / Public Access)
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-slate-300 bg-slate-50 text-sm">
            <div className="border-b border-slate-300 px-4 py-2.5 font-medium text-slate-700">
              Date of Manufacturing
            </div>
            <div className="border-b border-l border-slate-300 px-4 py-2.5 font-extrabold text-slate-900">
              {fmtDateGB(bag.manufacturingDate || bag.packedDate)}
            </div>

            <div className="border-b border-slate-300 px-4 py-2.5 font-medium text-slate-700">
              Size of Material
            </div>
            <div className="border-b border-l border-slate-300 px-4 py-2.5 font-extrabold text-slate-900">
              {bag.size}
            </div>

            <div className="border-b border-slate-300 px-4 py-2.5 font-medium text-slate-700">
              Weight of Bag
            </div>
            <div className="border-b border-l border-slate-300 px-4 py-2.5 font-extrabold text-slate-900">
              {Number(bag.qty).toFixed(3)} MT
            </div>

            <div className="px-4 py-2.5 font-medium text-slate-700">
              Quality
            </div>
            <div className="border-l border-slate-300 px-4 py-2.5">
              <span
                className={`inline-block rounded-md px-3 py-1 text-xs font-extrabold uppercase text-white ${
                  isPending
                    ? "bg-[#8a6500]"
                    : isLow
                      ? "bg-[#ef6c22]"
                      : "bg-[#17862d]"
                }`}
              >
                {qualityText}
              </span>
            </div>
          </div>

          <div className="mt-3 rounded-lg bg-zinc-950 py-2 text-center text-[11px] font-bold tracking-[3px] text-white">
            THANK YOU FOR CHOOSING OUR PRODUCT
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Bag Label
          </button>
          <a
            href={`${qrSrc}&format=png&download=1`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            <Download className="h-3.5 w-3.5" />
            QR PNG
          </a>
          <a
            href={`${bcSrc}&format=png&download=1`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            <Download className="h-3.5 w-3.5" />
            Barcode PNG
          </a>
          <a
            href={`/q/${bag.qrToken}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Test Outsider QR View
          </a>
          <Link
            href={`/scanner?code=${encodeURIComponent(bag.barcodeNo)}`}
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100"
          >
            <ScanLine className="h-3.5 w-3.5" />
            Open Staff Traceability
          </Link>
        </div>
      </div>
    </div>
  );
}
