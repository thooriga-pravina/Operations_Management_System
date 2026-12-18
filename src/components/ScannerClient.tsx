"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  ExternalLink,
  FileText,
  FlaskConical,
  ImageUp,
  LockOpen,
  QrCode,
  ScanLine,
  Search,
} from "lucide-react";
import { fmtDateGB, getBagQcDisplay } from "@/lib/quicklime";
import {
  createDualCodeReader,
  decodeCodeFromImageFile,
} from "@/lib/zx-scanner";
import { BagLabelModal } from "@/components/BagLabelModal";

export interface TraceableBag {
  id: string;
  barcodeNo: string;
  qrToken: string;
  stockSource: string;
  openingGroupNo: string;
  openingStockAsOf: string;
  batchNo: string;
  packedDate: string;
  manufacturingDate: string;
  shift: string;
  kiln: string;
  screen: string;
  size: string;
  silo: string;
  qty: number;
  location: string;
  originalLocation: string;
  packedBy: string;
  remarks: string;
  packingLot: string;
  lot: string;
  quality: string;
  qualityApproved: boolean;
  qcPurity: number | null;
  qcBy: string;
  qcDate: string;
  qcRemarks: string;
  qcAttachment: { id: string; fileName: string; sizeBytes: number } | null;
  qcHistory: Array<{
    quality?: string;
    purity?: number | null;
    qcBy?: string;
    qcDate?: string;
    rejectionReason?: string;
  }>;
  reQcRequired: boolean;
  reQcReason: string;
  reQcCompletedDate: string;
  publicViewMode: string;
  rawPublicViewMode: string;
  publicImage: { id: string; label: string } | null;
  publicRedirectUrl: string;
  isActive: boolean;
  shelf: {
    text: string;
    cls: string;
    days: number | null;
    endDate: string;
  };
  allocationStatus: string;
  dispatchInfo: {
    truckBatchId: string;
    dispatchDate: string;
    vehicle: string;
    transporterName: string;
    invoice: string;
    poNumber: string;
    customer: string;
    destination: string;
    qcStatus: string;
    weighbridgeWeight: number;
    weightDifference: number;
  } | null;
  transfers: Array<{
    id: string;
    date: string;
    fromLocation: string;
    toLocation: string;
    by: string;
    reason: string;
  }>;
  totalScans: number;
}

export function ScannerClient({ userRole = "admin" }: { userRole?: string }) {
  const searchParams = useSearchParams();
  const initialCode = searchParams.get("code") || "";

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const resultCardRef = useRef<HTMLDivElement | null>(null);
  const resolveRequestRef = useRef(0);
  const lastScannedRef = useRef<{ code: string; at: number }>({
    code: "",
    at: 0,
  });

  const [cameraActive, setCameraActive] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [manualInput, setManualInput] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detectedType, setDetectedType] = useState<"qr" | "barcode" | null>(
    null
  );
  const [bag, setBag] = useState<TraceableBag | null>(null);
  const [showLabel, setShowLabel] = useState(false);
  const [showMobileToast, setShowMobileToast] = useState(false);
  const [mobileToastVersion, setMobileToastVersion] = useState(0);

  const httpsWarning = useSyncExternalStore(
    () => () => {},
    () => {
      const isLocalhost =
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1";
      return !window.isSecureContext && !isLocalhost;
    },
    () => false
  );

  const triggerMobileSuccess = useCallback(() => {
    setShowMobileToast(true);
    setMobileToastVersion((version) => version + 1);
    if ("vibrate" in navigator) {
      navigator.vibrate(80);
    }
  }, []);

  const resolveCode = useCallback(async (rawCode: string) => {
    const trimmed = rawCode.trim();
    if (!trimmed) return;

    const requestId = ++resolveRequestRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/scan/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawCode: trimmed }),
      });
      const data = (await res.json()) as {
        detectedType?: "qr" | "barcode";
        bag?: TraceableBag;
        error?: string;
      };
      if (requestId !== resolveRequestRef.current) return;
      if (!res.ok || !data.bag) {
        setError(data.error || "Code not recognized.");
        return;
      }
      setDetectedType(data.detectedType ?? null);
      setBag(data.bag);
      triggerMobileSuccess();
    } catch {
      if (requestId === resolveRequestRef.current) {
        setError("Network error resolving code.");
      }
    } finally {
      if (requestId === resolveRequestRef.current) {
        setLoading(false);
      }
    }
  }, [triggerMobileSuccess]);

  useEffect(() => {
    if (!showMobileToast) return;
    const timer = window.setTimeout(() => setShowMobileToast(false), 2200);
    return () => window.clearTimeout(timer);
  }, [showMobileToast, mobileToastVersion]);

  useEffect(() => {
    const trimmed = initialCode.trim();
    if (!trimmed) return;

    const requestId = ++resolveRequestRef.current;
    fetch("/api/scan/resolve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rawCode: trimmed }),
    })
      .then(async (res) => ({
        ok: res.ok,
        data: (await res.json()) as {
          detectedType?: "qr" | "barcode";
          bag?: TraceableBag;
          error?: string;
        },
      }))
      .then(({ ok, data }) => {
        if (requestId !== resolveRequestRef.current) return;
        if (!ok || !data.bag) {
          setError(data.error || "Code not recognized.");
          return;
        }
        setDetectedType(data.detectedType ?? null);
        setBag(data.bag);
        triggerMobileSuccess();
      })
      .catch(() => {
        if (requestId === resolveRequestRef.current) {
          setError("Network error resolving code.");
        }
      });

    return () => {
      resolveRequestRef.current += 1;
    };
  }, [initialCode, resolveCode, triggerMobileSuccess]);

  const stopCamera = useCallback(() => {
    controlsRef.current?.stop();
    controlsRef.current = null;
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      controlsRef.current?.stop();
    };
  }, []);

  async function startCamera(deviceIdOverride?: string) {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "Camera API unavailable here. Use HTTPS (or localhost) for camera access, or upload a label image / type the barcode below."
      );
      return;
    }

    stopCamera();

    try {
      const reader = createDualCodeReader();
      const targetDevice = deviceIdOverride ?? selectedDeviceId;
      const constraints: MediaStreamConstraints = {
        video: targetDevice
          ? { deviceId: { exact: targetDevice } }
          : { facingMode: { ideal: "environment" } },
      };

      setCameraActive(true);
      const controls = await reader.decodeFromConstraints(
        constraints,
        videoRef.current ?? undefined,
        (result) => {
          if (!result) return;
          const text = result.getText();
          const now = Date.now();
          if (
            text === lastScannedRef.current.code &&
            now - lastScannedRef.current.at < 2500
          ) {
            return;
          }
          lastScannedRef.current = { code: text, at: now };
          setManualInput(text);
          void resolveCode(text);
        }
      );

      controlsRef.current = controls;
      const cams = await BrowserMultiFormatReader.listVideoInputDevices();
      setDevices(cams);
    } catch (err) {
      stopCamera();
      const msg = err instanceof Error ? err.message : "Could not start camera.";
      setError(`Camera access failed (${msg}).`);
    }
  }

  async function handleImageFileScan(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const text = await decodeCodeFromImageFile(file);
      setManualInput(text);
      await resolveCode(text);
    } catch {
      setError("Could not detect a QR code or Code 128 barcode in that image.");
    } finally {
      e.target.value = "";
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-teal-700">
            Internal Verification Cockpit
          </div>
          <h1 className="mt-0.5 text-xl font-bold tracking-tight text-zinc-950 sm:text-2xl">
            Dual QR &amp; Code 128 Scanner
          </h1>
          <p className="mt-1 text-xs text-zinc-500">
            Decode via live camera, USB barcode wedge, or label photo to open
            full kiln-to-truck traceability.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Authenticated Staff Session
        </span>
      </div>

      {httpsWarning && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <div className="text-xs font-semibold">
              HTTPS required for live mobile camera access
            </div>
            <p className="mt-0.5 text-xs text-amber-800">
              Serve over HTTPS (e.g. Vercel / tunnel) for phone camera scanning,
              or use USB scanner / image upload below.
            </p>
          </div>
        </div>
      )}

      <div className="grid min-w-0 gap-6 lg:grid-cols-12">
        {/* Left: Capture Deck */}
        <div className="min-w-0 space-y-4 lg:col-span-5">
          <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-950 text-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-3.5 py-2.5 sm:px-4 sm:py-3">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <ScanLine className="h-4 w-4 text-teal-400" />
                <span>Optical Viewfinder</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {devices.length > 1 && (
                  <select
                    value={selectedDeviceId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedDeviceId(nextId);
                      if (cameraActive) void startCamera(nextId);
                    }}
                    className="max-w-[135px] rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-200 sm:max-w-none"
                  >
                    <option value="">Auto Camera</option>
                    {devices.map((d, i) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || `Camera ${i + 1}`}
                      </option>
                    ))}
                  </select>
                )}

                {cameraActive ? (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <CameraOff className="h-3.5 w-3.5" />
                    Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => startCamera()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-500"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Start Camera
                  </button>
                )}
              </div>
            </div>

            <div className="relative flex aspect-[4/3] w-full items-center justify-center bg-black">
              <video
                ref={videoRef}
                playsInline
                muted
                className={`h-full w-full object-cover ${cameraActive ? "block" : "hidden"}`}
              />

              {!cameraActive && (
                <div className="p-6 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-900 text-teal-400">
                    <QrCode className="h-6 w-6" />
                  </div>
                  <p className="mt-3 text-xs font-semibold text-zinc-200">
                    Optical Scanner Standby
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500">
                    Start camera, upload a bag photo, or enter code manually.
                  </p>
                </div>
              )}

              {cameraActive && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="relative h-52 w-52">
                    <span className="absolute left-0 top-0 h-8 w-8 rounded-tl-xl border-l-4 border-t-4 border-teal-400" />
                    <span className="absolute right-0 top-0 h-8 w-8 rounded-tr-xl border-r-4 border-t-4 border-teal-400" />
                    <span className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-xl border-b-4 border-l-4 border-teal-400" />
                    <span className="absolute bottom-0 right-0 h-8 w-8 rounded-br-xl border-b-4 border-r-4 border-teal-400" />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-zinc-200/85 bg-white p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void resolveCode(manualInput);
              }}
              className="space-y-2.5"
            >
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                USB Hardware Wedge / Manual Entry
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="Enter 00001 or /q/<token>"
                  className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-zinc-200 px-3 py-2 font-mono text-base outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 sm:min-h-0 sm:text-sm"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 sm:min-h-0 sm:px-4"
                >
                  <Search className="h-3.5 w-3.5" />
                  {loading ? "..." : "Lookup"}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                <span className="text-zinc-400">Sample bags:</span>
                {["00001", "00004", "00006", "00008"].map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setManualInput(code);
                      void resolveCode(code);
                    }}
                    className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 font-mono font-semibold text-zinc-700 hover:border-teal-400 hover:text-teal-800"
                  >
                    {code}
                  </button>
                ))}
              </div>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3">
              <span className="text-xs text-zinc-500">
                Decode saved QR/Barcode image
              </span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100">
                <ImageUp className="h-3.5 w-3.5 text-teal-700" />
                <span>Upload Label File</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageFileScan}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Right: Structured Traceability Passport */}
        <div className="min-w-0 lg:col-span-7">
          {error && (
            <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {bag ? (
            <div
              ref={resultCardRef}
              className="min-w-0 space-y-4 rounded-2xl border border-zinc-200/85 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:space-y-5 sm:p-6"
            >
              <div
                role="status"
                aria-live="polite"
                className={`fixed inset-x-3 bottom-20 z-50 rounded-2xl border border-emerald-300 bg-emerald-600 p-4 text-white shadow-2xl transition-opacity sm:hidden ${
                  showMobileToast ? "block" : "hidden"
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white/15">
                    <CheckCircle2 className="h-7 w-7 text-white" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-base font-bold">
                      {detectedType === "barcode"
                        ? "Barcode Scanned Successfully"
                        : "QR Code Scanned Successfully"}
                    </p>
                    <p className="mt-1 text-sm text-emerald-50">
                      Decoded code:{" "}
                      <span className="font-mono text-base font-bold text-white">
                        {bag.barcodeNo}
                      </span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    resultCardRef.current?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    })
                  }
                  className="mt-4 w-full rounded-xl bg-white px-4 py-3 text-sm font-bold text-emerald-800 shadow-sm"
                >
                  Open Bag Result
                </button>
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                <div className="min-w-0">
                  <p className="text-sm font-bold">
                    {detectedType === "barcode"
                      ? "Barcode Scanned Successfully."
                      : "QR Code Scanned Successfully."}
                  </p>
                  <p className="mt-0.5 text-xs text-emerald-800">
                    The decoded code is{" "}
                    <span className="font-mono font-bold text-emerald-950">
                      {bag.barcodeNo}
                    </span>
                    .
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                    <LockOpen className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-mono text-lg font-bold text-zinc-950">
                      Bag {bag.barcodeNo}
                    </h2>
                    <p className="text-xs text-zinc-500">
                      Decoded via{" "}
                      {detectedType === "qr" ? "QR URL" : "Code 128"} •{" "}
                      {bag.stockSource} • {bag.totalScans} audit scan(s)
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(userRole === "qc" ||
                    userRole === "admin" ||
                    !bag.qualityApproved) &&
                    bag.allocationStatus !== "DISPATCHED" && (
                      <Link
                        href={`/quality?code=${encodeURIComponent(bag.barcodeNo)}`}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 sm:w-auto sm:py-1.5"
                      >
                        <FlaskConical className="h-3.5 w-3.5" />
                        {userRole === "qc" ? "QA Check & Edit" : "Lab QC Inspect"}
                      </Link>
                    )}
                  <button
                    type="button"
                    onClick={() => setShowLabel(true)}
                    className="rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
                  >
                    Print Label
                  </button>
                  <a
                    href={`/q/${bag.qrToken}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Outsider View ({bag.publicViewMode})
                  </a>
                </div>
              </div>

              {/* Status Rail */}
              <div className="flex flex-wrap gap-2 text-xs">
                {(() => {
                  const qcInfo = getBagQcDisplay(bag);
                  return (
                    <span
                      className={`rounded-full border px-3 py-1 font-semibold ${
                        qcInfo.tone === "emerald"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : qcInfo.tone === "rose"
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : "border-amber-200 bg-amber-50 text-amber-800"
                      }`}
                    >
                      QC: {qcInfo.label}
                    </span>
                  );
                })()}
                <span className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1 font-semibold text-sky-800">
                  Allocation: {bag.allocationStatus}
                </span>
                <span
                  className={`rounded-full border px-3 py-1 font-semibold ${
                    bag.shelf.cls === "safe"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : bag.shelf.cls === "expired" || bag.shelf.cls === "dead"
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : "border-amber-200 bg-amber-50 text-amber-800"
                  }`}
                >
                  Shelf: {bag.shelf.text}
                  {bag.shelf.days != null ? ` (${bag.shelf.days}d)` : ""}
                </span>
              </div>

              {/* Manufacturing & Lab Passport Grid */}
              <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                {[
                  ["Packing Batch No.", bag.batchNo],
                  ["Final Lot No.", bag.lot || bag.packingLot],
                  ["Packed Date", fmtDateGB(bag.packedDate)],
                  ["Shift / Kiln", `${bag.shift} / ${bag.kiln}`],
                  ["Screen", bag.screen],
                  ["Material Size", bag.size],
                  ["Packed Silo", bag.silo],
                  ["Bag Weight", `${bag.qty.toFixed(3)} MT`],
                  ["Yard Location", bag.location],
                  ["Packed By", bag.packedBy],
                  [
                    "Purity CaO %",
                    bag.qcPurity != null ? `${bag.qcPurity}%` : "-",
                  ],
                  ["QC Inspector", bag.qcBy || "-"],
                  ["QC Date", fmtDateGB(bag.qcDate)],
                  ["Shelf Expiry", fmtDateGB(bag.shelf.endDate)],
                ].map(([label, val]) => (
                  <div
                    key={label}
                    className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-2.5"
                  >
                    <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                      {label}
                    </div>
                    <div className="mt-0.5 break-all font-semibold text-zinc-900">
                      {val}
                    </div>
                  </div>
                ))}
              </div>

              {bag.qcRemarks && (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-700">
                  <span className="font-semibold text-zinc-900">
                    QC Notes:{" "}
                  </span>
                  {bag.qcRemarks}
                </div>
              )}

              {bag.qcAttachment && (
                <a
                  href={`/api/attachments/${bag.qcAttachment.id}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
                >
                  <FileText className="h-3.5 w-3.5 text-teal-700" />
                  Download Lab Certificate ({bag.qcAttachment.fileName})
                </a>
              )}

              {bag.dispatchInfo && (
                <div className="rounded-2xl border border-teal-200/80 bg-teal-50/40 p-4 text-xs">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-teal-800">
                    Truck Dispatch &amp; PO Assignment
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <div>
                      <span className="text-zinc-500">Customer:</span>{" "}
                      <strong className="text-zinc-900">
                        {bag.dispatchInfo.customer}
                      </strong>
                    </div>
                    <div>
                      <span className="text-zinc-500">PO Number:</span>{" "}
                      <strong className="font-mono text-zinc-900">
                        {bag.dispatchInfo.poNumber}
                      </strong>
                    </div>
                    <div>
                      <span className="text-zinc-500">Invoice:</span>{" "}
                      <strong className="font-mono text-zinc-900">
                        {bag.dispatchInfo.invoice || "-"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-zinc-500">Vehicle:</span>{" "}
                      <strong className="text-zinc-900">
                        {bag.dispatchInfo.vehicle} (
                        {bag.dispatchInfo.transporterName})
                      </strong>
                    </div>
                    <div>
                      <span className="text-zinc-500">Date:</span>{" "}
                      <strong className="text-zinc-900">
                        {fmtDateGB(bag.dispatchInfo.dispatchDate)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-zinc-500">Gate QC:</span>{" "}
                      <strong className="text-zinc-900">
                        {bag.dispatchInfo.qcStatus}
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              {bag.transfers.length > 0 && (
                <div className="rounded-2xl border border-zinc-200 p-4 text-xs">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    Location Movement History
                  </div>
                  <ul className="space-y-1.5">
                    {bag.transfers.map((tr) => (
                      <li key={tr.id} className="text-zinc-700">
                        <span className="font-mono text-zinc-400">
                          {fmtDateGB(tr.date)}
                        </span>{" "}
                        • <strong>{tr.fromLocation}</strong> →{" "}
                        <strong>{tr.toLocation}</strong> ({tr.reason} by{" "}
                        {tr.by})
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-300 bg-white p-10 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-400">
                <ScanLine className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-sm font-semibold text-zinc-900">
                Ready for Barcode or QR Scan
              </h2>
              <p className="mt-1 max-w-sm text-xs text-zinc-500">
                Use the camera viewfinder, USB scanner, or sample tags on the
                left to inspect full plant traceability for any Quicklime bag.
              </p>
            </div>
          )}
        </div>
      </div>

      <BagLabelModal
        bag={
          showLabel && bag
            ? {
                barcodeNo: bag.barcodeNo,
                qrToken: bag.qrToken,
                manufacturingDate: bag.manufacturingDate,
                packedDate: bag.packedDate,
                size: bag.size,
                qty: bag.qty,
                quality: bag.quality,
                qualityApproved: bag.qualityApproved,
              }
            : null
        }
        onClose={() => setShowLabel(false)}
      />
    </div>
  );
}
