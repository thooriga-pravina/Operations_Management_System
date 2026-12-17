"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { type IScannerControls } from "@zxing/browser";
import {
  ArrowRight,
  Ban,
  Camera,
  CameraOff,
  CheckCircle2,
  FileText,
  FlaskConical,
  ImageUp,
  RotateCcw,
  ScanLine,
  Search,
  Upload,
  X,
} from "lucide-react";
import { fmtDateGB, getBagQcDisplay } from "@/lib/quicklime";
import type { MasterSnapshot } from "@/lib/quicklime-server";
import { createDualCodeReader, decodeCodeFromImageFile } from "@/lib/zx-scanner";
import {
  AlertBanner,
  KpiCard,
  PageHeader,
  StatusBadge,
  SurfaceCard,
  ui,
} from "@/components/ui";

export interface QualityBatch {
  batchId: string;
  batchNo: string;
  approved: boolean;
  bagsCount: number;
  totalBatchBags: number;
  qty: number;
  pendingBarcodes: string[];
  sampleBarcode: string;
  first: {
    packedDate: string;
    shift: string;
    kiln: string;
    size: string;
    silo: string;
    lot: string;
    packingLot: string;
    quality: string;
    qcPurity: number | null;
    qcBy: string;
    qcDate: string;
    reQcRequired: boolean;
    reQcReason: string;
    previousQuality: string;
    previousQcPurity: number | null;
  };
  attachment: { id: string; fileName: string; sizeBytes: number } | null;
}

export interface RejectedBagRow {
  id: string;
  barcodeNo: string;
  batchId: string;
  batchNo: string;
  packedDate: string;
  kiln: string;
  size: string;
  silo: string;
  qty: number;
  location: string;
  packingLot: string;
  lot: string;
  qcPurity: number | null;
  qcBy: string;
  qcDate: string;
  qcRemarks: string;
  allocated: boolean;
}

export interface ReQcBag {
  id: string;
  barcodeNo: string;
  quality: string;
  lot: string;
  packedDate: string;
  size: string;
  qty: number;
  location: string;
  qcPurity: number | null;
  reQcCompletedDate: string;
}

interface ScannedLabBag {
  id: string;
  barcodeNo: string;
  batchId: string;
  batchNo: string;
  packedDate: string;
  shift: string;
  kiln: string;
  size: string;
  silo: string;
  qty: number;
  location: string;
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
  reQcRequired: boolean;
  reQcReason: string;
  expiryDate?: string;
  shelf?: { text: string; days: number | null; endDate: string };
  allocationStatus: string;
  dispatchInfo: { vehicle: string; qcStatus: string } | null;
}

export function QualityClient({
  master,
  initialPending,
  initialApproved,
  initialRejected,
  initialReQc,
  today,
  initialCode = "",
  userRole = "admin",
}: {
  master: MasterSnapshot;
  initialPending: QualityBatch[];
  initialApproved: QualityBatch[];
  initialRejected: RejectedBagRow[];
  initialReQc: ReQcBag[];
  today: string;
  initialCode?: string;
  userRole?: string;
}) {
  const [pending, setPending] = useState<QualityBatch[]>(initialPending);
  const [approved, setApproved] = useState<QualityBatch[]>(initialApproved);
  const [rejected, setRejected] = useState<RejectedBagRow[]>(initialRejected);
  const [reQc, setReQc] = useState<ReQcBag[]>(initialReQc);
  const [historyTab, setHistoryTab] = useState<"approved" | "rejected" | "reqc">(
    initialRejected.length > 0 ? "rejected" : "approved"
  );

  const defaultQc =
    master.qualityTeam.find((q) => q.id === master.defaultQualityControllerId)
      ?.name ??
    master.qualityTeam.find((q) => q.active)?.name ??
    "";

  const [selectedBatchId, setSelectedBatchId] = useState(
    initialPending[0]?.batchId ?? ""
  );

  // Scan-to-QC state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const lastScannedRef = useRef<{ code: string; at: number }>({
    code: "",
    at: 0,
  });

  const [scanInput, setScanInput] = useState(initialCode);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scannedBag, setScannedBag] = useState<ScannedLabBag | null>(null);

  // Editable bag details when a specific bag is scanned
  const [bagQty, setBagQty] = useState("");
  const [bagSize, setBagSize] = useState("");
  const [bagLocation, setBagLocation] = useState("");
  const [bagKiln, setBagKiln] = useState("");
  const [bagSilo, setBagSilo] = useState("");
  const [bagExpiryDate, setBagExpiryDate] = useState("");
  const [bagRemarks, setBagRemarks] = useState("");
  const [applyToBatch, setApplyToBatch] = useState(false);

  // Lab QC fields
  const [qcDate, setQcDate] = useState(today);
  const [qcBy, setQcBy] = useState(defaultQc);
  const [qcPurity, setQcPurity] = useState("");
  const [quality, setQuality] = useState(master.qualities[0] ?? "High Purity");
  const [qcRemarks, setQcRemarks] = useState("");
  const [attachment, setAttachment] = useState<{
    id: string;
    fileName: string;
    sizeBytes: number;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    controlsRef.current?.stop();
    controlsRef.current = null;
    setCameraOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      controlsRef.current?.stop();
    };
  }, []);

  const populateFromBag = useCallback(
    (bag: ScannedLabBag) => {
      setScannedBag(bag);
      setScanInput(bag.barcodeNo);
      setSelectedBatchId(bag.batchId || "");
      setBagQty(bag.qty.toFixed(3));
      setBagSize(bag.size);
      setBagLocation(bag.location);
      setBagKiln(bag.kiln);
      setBagSilo(bag.silo);
      setBagExpiryDate(bag.expiryDate || "");
      setBagRemarks(bag.remarks || "");
      setApplyToBatch(false);
      setQcDate(bag.qcDate || today);
      setQcBy(bag.qcBy || defaultQc);
      setQcPurity(bag.qcPurity != null ? String(bag.qcPurity) : "");
      setQuality(
        bag.quality &&
          bag.quality !== "Pending QC" &&
          bag.quality !== "QC Rejected"
          ? bag.quality
          : master.qualities[0] ?? "High Purity"
      );
      setQcRemarks(bag.qcRemarks || "");
      setAttachment(bag.qcAttachment ?? null);
    },
    [defaultQc, master.qualities, today]
  );

  const lookupBag = useCallback(
    async (rawCode: string, preserveNotice = false) => {
      const cleaned = rawCode.trim();
      if (!cleaned) return;
      setScanning(true);
      setError(null);
      if (!preserveNotice) setNotice(null);
      try {
        const res = await fetch("/api/scan/resolve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rawCode: cleaned }),
        });
        const data = (await res.json()) as {
          bag?: ScannedLabBag;
          error?: string;
        };
        if (!res.ok || !data.bag) {
          setError(data.error || "Code not recognized.");
          return;
        }
        populateFromBag(data.bag);
        stopCamera();
      } catch {
        setError("Network error resolving scanned code.");
      } finally {
        setScanning(false);
      }
    },
    [populateFromBag, stopCamera]
  );

  useEffect(() => {
    const trimmed = initialCode.trim();
    if (!trimmed) return;
    let cancelled = false;

    fetch("/api/scan/resolve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rawCode: trimmed }),
    })
      .then(async (res) => ({
        ok: res.ok,
        data: (await res.json()) as { bag?: ScannedLabBag; error?: string },
      }))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok || !data.bag) {
          setError(data.error || "Code not recognized.");
          return;
        }
        populateFromBag(data.bag);
      })
      .catch(() => {
        if (!cancelled) setError("Network error resolving code.");
      });

    return () => {
      cancelled = true;
    };
  }, [initialCode, populateFromBag]);

  async function startCamera() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "Camera access needs HTTPS (or localhost). Use Photo Scan or enter the bag barcode below."
      );
      return;
    }
    stopCamera();
    setCameraOpen(true);

    // Wait one animation frame for <video> mount before starting decode
    requestAnimationFrame(async () => {
      try {
        const reader = createDualCodeReader();
        const controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" } } },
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
            setScanInput(text);
            void lookupBag(text);
          }
        );
        controlsRef.current = controls;
      } catch (err) {
        stopCamera();
        const msg =
          err instanceof Error ? err.message : "Could not open camera.";
        setError(`Camera failed (${msg}).`);
      }
    });
  }

  async function handlePhotoScan(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setScanning(true);
    try {
      const decoded = await decodeCodeFromImageFile(file);
      setScanInput(decoded);
      await lookupBag(decoded);
    } catch {
      setError("Could not detect a QR code or Code 128 barcode in that image.");
      setScanning(false);
    } finally {
      e.target.value = "";
    }
  }

  async function reload(preferredBatchId?: string) {
    const res = await fetch("/api/quality");
    if (!res.ok) return;
    const data = (await res.json()) as {
      pendingBatches: QualityBatch[];
      approvedBatches: QualityBatch[];
      rejectedBags: RejectedBagRow[];
      reQcAvailable: ReQcBag[];
    };
    setPending(data.pendingBatches);
    setApproved(data.approvedBatches);
    setRejected(data.rejectedBags);
    setReQc(data.reQcAvailable);
    if (
      preferredBatchId &&
      data.pendingBatches.some((b) => b.batchId === preferredBatchId)
    ) {
      setSelectedBatchId(preferredBatchId);
    } else {
      setSelectedBatchId(data.pendingBatches[0]?.batchId ?? "");
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", "quality");
      const res = await fetch("/api/attachments", { method: "POST", body: fd });
      const data = (await res.json()) as {
        attachment?: { id: string; fileName: string; sizeBytes: number };
        error?: string;
      };
      if (!res.ok || !data.attachment) {
        setError(data.error || "Attachment upload failed.");
        return;
      }
      setAttachment(data.attachment);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function submitDecision(decision: "approve" | "reject" | "save_only") {
    setError(null);
    setNotice(null);

    if (!scannedBag && !selectedBatchId) {
      setError("Scan a bag code or select a pending batch first.");
      return;
    }

    setSaving(true);
    try {
      const payload = scannedBag
        ? {
            decision,
            bagId: scannedBag.id,
            applyToBatch: decision !== "save_only" && applyToBatch,
            qty: bagQty,
            size: bagSize,
            location: bagLocation,
            kiln: bagKiln,
            silo: bagSilo,
            expiryDate: bagExpiryDate,
            bagRemarks,
            qcDate,
            qcBy,
            qcPurity,
            quality,
            qcRemarks,
            qcAttachmentId: attachment?.id ?? null,
          }
        : {
            decision,
            batchId: selectedBatchId,
            qcDate,
            qcBy,
            qcPurity,
            quality,
            qcRemarks,
            qcAttachmentId: attachment?.id ?? null,
          };

      const res = await fetch("/api/quality", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        decision?: "approve" | "reject" | "save_only";
        finalLot?: string;
        updatedCount?: number;
        bagBarcodeNo?: string | null;
        isReQc?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to save Lab QC decision.");
        return;
      }

      if (data.decision === "save_only") {
        setNotice(
          `Saved updated product values for Bag ${scannedBag?.barcodeNo ?? data.bagBarcodeNo ?? ""} (${data.finalLot}).`
        );
        await reload(scannedBag?.batchId ?? selectedBatchId);
        if (scannedBag?.barcodeNo) {
          await lookupBag(scannedBag.barcodeNo, true);
        }
        return;
      } else if (data.decision === "reject") {
        setNotice(
          scannedBag && !applyToBatch
            ? `Bag ${scannedBag.barcodeNo} marked QC Rejected and moved to Hold.`
            : `${data.updatedCount} bag(s) marked QC Rejected and moved to Hold.`
        );
        setHistoryTab("rejected");
      } else {
        setNotice(
          scannedBag && !applyToBatch
            ? `Approved Bag ${scannedBag.barcodeNo} (${data.finalLot}). Ready for Truck Dispatch.`
            : `${data.isReQc ? "Re-QC completed" : "Quality finalized"} for ${data.updatedCount} bag(s). Final Lot: ${data.finalLot}`
        );
      }

      const prevBatchId = scannedBag?.batchId ?? selectedBatchId;
      setScannedBag(null);
      setScanInput("");
      setQcPurity("");
      setQcRemarks("");
      setAttachment(null);
      await reload(prevBatchId);
    } finally {
      setSaving(false);
    }
  }

  const selectedBatch =
    pending.find((b) => b.batchId === selectedBatchId) ?? null;

  const isBagLocked = Boolean(scannedBag?.dispatchInfo);
  const scannedBadge = scannedBag ? getBagQcDisplay(scannedBag) : null;
  const quickPendingBarcodes = pending
    .flatMap((b) => b.pendingBarcodes)
    .slice(0, 8);

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        eyebrow="Production & Lab"
        title="Laboratory Quality Workbench"
        description="Scan a bag sticker or pick a batch to verify bag details, enter CaO purity score, and approve or reject."
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <KpiCard
          label="Pending Queue"
          value={pending.length}
          tone={pending.length > 0 ? "amber" : "emerald"}
          icon={<FlaskConical className="h-4 w-4" />}
        />
        <KpiCard
          label="QC Rejected / Hold"
          value={rejected.length}
          sublabel={rejected.length > 0 ? "Click to inspect holds" : "Zero rejections"}
          tone={rejected.length > 0 ? "rose" : "emerald"}
          onClick={() => setHistoryTab("rejected")}
          icon={<Ban className="h-4 w-4" />}
        />
        <KpiCard
          label="Approved Batches"
          value={approved.length}
          tone="emerald"
          onClick={() => setHistoryTab("approved")}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KpiCard
          label="Re-QC Ready Bags"
          value={reQc.length}
          tone="teal"
          onClick={() => setHistoryTab("reqc")}
          icon={<FileText className="h-4 w-4" />}
        />
      </div>

      {/* Scan-Specified Lab QC Input Deck */}
      <SurfaceCard
        title="Scan Bag for Lab QC"
        subtitle="Scan the bag QR or Code 128 barcode (phone camera, handheld scanner, or type ID) to inspect & approve/reject"
        action={
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            {cameraOpen ? (
              <button
                type="button"
                onClick={stopCamera}
                className={ui.btnDanger}
              >
                <CameraOff className="h-3.5 w-3.5" />
                Stop Camera
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startCamera()}
                className={ui.btnTeal}
              >
                <Camera className="h-3.5 w-3.5" />
                Scan Camera
              </button>
            )}
            <label className={`${ui.btnSecondary} cursor-pointer`}>
              <ImageUp className="h-3.5 w-3.5 text-teal-700" />
              <span>Photo Scan</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoScan}
                className="hidden"
              />
            </label>
          </div>
        }
      >
        <div className="space-y-3">
          {cameraOpen && (
            <div className="relative mx-auto aspect-[4/3] max-h-64 w-full max-w-md overflow-hidden rounded-2xl border border-zinc-300 bg-black">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-40 w-40 rounded-xl border-2 border-teal-400/90" />
              </div>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void lookupBag(scanInput);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder="Scan QR or enter Bag Barcode (e.g. 00009)..."
              className={`${ui.input} min-w-0 flex-1 font-mono`}
            />
            <button
              type="submit"
              disabled={scanning}
              className={`${ui.btnPrimary} shrink-0`}
            >
              <Search className="h-3.5 w-3.5" />
              {scanning ? "Finding..." : "Find Bag"}
            </button>
          </form>

          {quickPendingBarcodes.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-zinc-500">Pending bags:</span>
              {quickPendingBarcodes.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => void lookupBag(code)}
                  className={`rounded-lg border px-2.5 py-1 font-mono font-semibold transition ${
                    scannedBag?.barcodeNo === code
                      ? "border-teal-600 bg-teal-700 text-white"
                      : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-teal-400 hover:text-teal-800"
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          )}
        </div>
      </SurfaceCard>

      {/* Split Lab Queue + Scanned Bag / Batch Inspector */}
      <div className="grid gap-6 lg:grid-cols-12">
        <SurfaceCard
          title="Pending Inspection Queue"
          subtitle="Pick a batch or click any bag number below"
          className="lg:col-span-4"
        >
          {pending.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 py-8 text-center text-xs text-zinc-400">
              All packed batches have been inspected.
            </div>
          ) : (
            <div className="space-y-2.5">
              {pending.map((x) => {
                const active = x.batchId === selectedBatchId;
                return (
                  <div
                    key={x.batchId}
                    className={`rounded-xl border p-3 transition ${
                      active
                        ? "border-teal-600 bg-teal-50/70"
                        : "border-zinc-200 bg-white hover:border-zinc-300"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setScannedBag(null);
                        setSelectedBatchId(x.batchId);
                        setError(null);
                        setNotice(null);
                      }}
                      className="w-full text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-zinc-950">
                          {x.batchNo}
                        </span>
                        <StatusBadge
                          tone={x.first.reQcRequired ? "rose" : "amber"}
                        >
                          {x.first.reQcRequired ? "Re-QC" : "Pending"}
                        </StatusBadge>
                      </div>
                      <div className="mt-1 text-xs text-zinc-600">
                        {x.first.size} • {x.bagsCount}/{x.totalBatchBags} pending
                        ({x.qty.toFixed(3)} MT)
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-400">
                        Packed {fmtDateGB(x.first.packedDate)} • {x.first.kiln}
                      </div>
                    </button>

                    {x.pendingBarcodes.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1 border-t border-zinc-200/70 pt-2">
                        {x.pendingBarcodes.slice(0, 8).map((code) => (
                          <button
                            key={code}
                            type="button"
                            onClick={() => void lookupBag(code)}
                            className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                              scannedBag?.barcodeNo === code
                                ? "border-teal-700 bg-teal-700 text-white"
                                : "border-zinc-200 bg-white text-zinc-700 hover:border-teal-500"
                            }`}
                          >
                            #{code}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </SurfaceCard>

        <SurfaceCard
          title={
            scannedBag
              ? `Scanned Bag #${scannedBag.barcodeNo} — Lab QC & Details`
              : selectedBatch
                ? `Batch ${selectedBatch.batchNo} — Lab QC`
                : "Lab Inspection Form"
          }
          subtitle={
            scannedBag
              ? `Batch ${scannedBag.batchNo} • Packed ${fmtDateGB(scannedBag.packedDate)} • Edit bag details, enter CaO score, and Approve or Reject`
              : "Apply purity and classification to the entire batch, or scan a bag above for per-bag decision"
          }
          action={
            scannedBag && (
              <button
                type="button"
                onClick={() => {
                  setScannedBag(null);
                  setScanInput("");
                }}
                className={ui.btnSecondary}
              >
                <X className="h-3.5 w-3.5" />
                Clear Bag
              </button>
            )
          }
          className="lg:col-span-8"
        >
          <div className="space-y-4">
            <AlertBanner type="error" message={error} />
            <AlertBanner
              type="success"
              message={notice}
              action={
                userRole !== "qc" ? (
                  <Link href="/dispatch" className={ui.btnTeal}>
                    Load Approved Stock
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                ) : undefined
              }
            />

            {scannedBag && (
              <div className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3.5 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1 font-mono text-xs font-bold text-white">
                      <ScanLine className="h-3.5 w-3.5 text-teal-400" />
                      Bag {scannedBag.barcodeNo}
                    </span>
                    {scannedBadge && (
                      <StatusBadge tone={scannedBadge.tone}>
                        {scannedBadge.label}
                      </StatusBadge>
                    )}
                    <StatusBadge
                      tone={
                        scannedBag.allocationStatus === "DISPATCHED"
                          ? "sky"
                          : scannedBag.allocationStatus === "AVAILABLE"
                            ? "emerald"
                            : "amber"
                      }
                    >
                      {scannedBag.allocationStatus}
                    </StatusBadge>
                  </div>
                  <span className="font-mono text-[11px] text-zinc-500">
                    Lot: {scannedBag.lot}
                  </span>
                </div>

                {isBagLocked && scannedBag.dispatchInfo && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                    Assigned to Truck {scannedBag.dispatchInfo.vehicle} (
                    {scannedBag.dispatchInfo.qcStatus}). Reject at Gate QC if
                    re-testing is needed.
                  </div>
                )}

                {scannedBag.reQcRequired && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                    <strong>Re-QC Needed:</strong> {scannedBag.reQcReason}
                  </div>
                )}

                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  Bag Information (Verify or Edit)
                </div>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <div>
                    <label className={ui.label}>Net Weight (MT)</label>
                    <input
                      type="number"
                      step="0.001"
                      min={0.6}
                      max={1.4}
                      disabled={isBagLocked}
                      value={bagQty}
                      onChange={(e) => setBagQty(e.target.value)}
                      className={`${ui.input} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={ui.label}>Material Size</label>
                    <select
                      disabled={isBagLocked}
                      value={bagSize}
                      onChange={(e) => setBagSize(e.target.value)}
                      className={ui.select}
                    >
                      {master.sizes.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={ui.label}>Yard Location</label>
                    <select
                      disabled={isBagLocked}
                      value={bagLocation}
                      onChange={(e) => setBagLocation(e.target.value)}
                      className={ui.select}
                    >
                      {master.locations.map((loc) => (
                        <option key={loc}>{loc}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={ui.label}>Kiln</label>
                    <select
                      disabled={isBagLocked}
                      value={bagKiln}
                      onChange={(e) => setBagKiln(e.target.value)}
                      className={ui.select}
                    >
                      {master.kilns.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={ui.label}>Silo</label>
                    <select
                      disabled={isBagLocked}
                      value={bagSilo}
                      onChange={(e) => setBagSilo(e.target.value)}
                      className={ui.select}
                    >
                      {master.silos.map((sl) => (
                        <option key={sl}>{sl}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={ui.label}>Expiry Date</label>
                    <input
                      type="date"
                      disabled={isBagLocked}
                      value={bagExpiryDate}
                      onChange={(e) => setBagExpiryDate(e.target.value)}
                      className={ui.input}
                    />
                    {!bagExpiryDate && scannedBag.shelf?.endDate && (
                      <div className="mt-1 text-[10px] text-zinc-500">
                        Default shelf end: {fmtDateGB(scannedBag.shelf.endDate)}
                      </div>
                    )}
                  </div>
                  <div className="sm:col-span-2">
                    <label className={ui.label}>Bag Remarks</label>
                    <input
                      type="text"
                      disabled={isBagLocked}
                      value={bagRemarks}
                      onChange={(e) => setBagRemarks(e.target.value)}
                      placeholder="Packing / bag notes"
                      className={ui.input}
                    />
                  </div>
                </div>
              </div>
            )}

            {!scannedBag && selectedBatch?.first.reQcRequired && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
                <strong>Gate Rejection Re-QC:</strong> Previous Grade{" "}
                {selectedBatch.first.previousQuality || "-"} (
                {selectedBatch.first.previousQcPurity ?? "-"}% CaO) • Reason:{" "}
                {selectedBatch.first.reQcReason}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className={ui.label}>QC Date</label>
                <input
                  type="date"
                  disabled={isBagLocked}
                  value={qcDate}
                  onChange={(e) => setQcDate(e.target.value)}
                  className={ui.input}
                />
              </div>
              <div>
                <label className={ui.label}>Quality Controller</label>
                <select
                  disabled={isBagLocked}
                  value={qcBy}
                  onChange={(e) => setQcBy(e.target.value)}
                  className={ui.select}
                >
                  <option value="">Select controller</option>
                  {master.qualityTeam
                    .filter((q) => q.active)
                    .map((q) => (
                      <option key={q.id} value={q.name}>
                        {q.name}
                        {q.employeeId ? ` (${q.employeeId})` : ""}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className={ui.label}>Tested Purity / CaO %</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  disabled={isBagLocked}
                  value={qcPurity}
                  onChange={(e) => setQcPurity(e.target.value)}
                  placeholder="e.g. 93.80"
                  className={`${ui.input} font-mono`}
                />
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {["94.2", "92.5", "90.0", "86.0"].map((v) => (
                    <button
                      key={v}
                      type="button"
                      disabled={isBagLocked}
                      onClick={() => setQcPurity(v)}
                      className="rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-zinc-600 hover:border-teal-500 hover:text-teal-800"
                    >
                      {v}%
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className={ui.label}>Final Quality Classification</label>
                <select
                  disabled={isBagLocked}
                  value={quality}
                  onChange={(e) => setQuality(e.target.value)}
                  className={ui.select}
                >
                  {master.qualities.map((q) => (
                    <option key={q}>{q}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className={ui.label}>
                  Lab Remarks / Rejection Reason
                </label>
                <input
                  type="text"
                  disabled={isBagLocked}
                  value={qcRemarks}
                  onChange={(e) => setQcRemarks(e.target.value)}
                  placeholder="Enter lab score observations (required if rejecting)..."
                  className={ui.input}
                />
              </div>
            </div>

            {scannedBag &&
              selectedBatch &&
              selectedBatch.bagsCount > 1 &&
              !isBagLocked && (
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs font-medium text-zinc-700">
                  <input
                    type="checkbox"
                    checked={applyToBatch}
                    onChange={(e) => setApplyToBatch(e.target.checked)}
                    className="h-4 w-4 accent-teal-700"
                  />
                  <span>
                    Also apply Purity, Grade &amp; Decision to all{" "}
                    <strong>{selectedBatch.bagsCount} pending bags</strong> in
                    batch <span className="font-mono">{selectedBatch.batchNo}</span>
                  </span>
                </label>
              )}

            <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100">
                  <Upload className="h-3.5 w-3.5 text-teal-700" />
                  <span>
                    {uploading ? "Uploading..." : "Attach Certificate (PDF)"}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx"
                    onChange={handleFileUpload}
                    disabled={uploading || isBagLocked}
                    className="hidden"
                  />
                </label>
                {attachment && (
                  <StatusBadge tone="emerald">
                    {attachment.fileName} (
                    {(attachment.sizeBytes / 1024).toFixed(1)} KB)
                  </StatusBadge>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {scannedBag && (
                  <button
                    type="button"
                    onClick={() => void submitDecision("save_only")}
                    disabled={saving || isBagLocked}
                    className={ui.btnSecondary}
                  >
                    {saving ? "Saving..." : "Save Product Edits"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void submitDecision("reject")}
                  disabled={saving || isBagLocked || (!scannedBag && !selectedBatch)}
                  className={ui.btnDanger}
                >
                  <Ban className="h-3.5 w-3.5" />
                  {saving
                    ? "Saving..."
                    : scannedBag && !applyToBatch
                      ? "Reject Bag"
                      : "Reject Batch"}
                </button>
                <button
                  type="button"
                  onClick={() => void submitDecision("approve")}
                  disabled={saving || isBagLocked || (!scannedBag && !selectedBatch)}
                  className={ui.btnTeal}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {saving
                    ? "Saving..."
                    : scannedBag && !applyToBatch
                      ? "Approve Bag"
                      : selectedBatch
                        ? `Approve Batch (${selectedBatch.bagsCount})`
                        : "Approve Batch"}
                </button>
              </div>
            </div>

            {selectedBatch && !scannedBag && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-2.5 text-xs">
                  <span className="text-[10px] uppercase text-zinc-400">
                    Batch
                  </span>
                  <div className="font-mono font-bold text-zinc-900">
                    {selectedBatch.batchNo}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-2.5 text-xs">
                  <span className="text-[10px] uppercase text-zinc-400">
                    Size
                  </span>
                  <div className="font-semibold text-zinc-900">
                    {selectedBatch.first.size}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-2.5 text-xs">
                  <span className="text-[10px] uppercase text-zinc-400">
                    Pending Bags
                  </span>
                  <div className="font-mono font-bold text-zinc-900">
                    {selectedBatch.bagsCount}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-2.5 text-xs">
                  <span className="text-[10px] uppercase text-zinc-400">
                    Quantity
                  </span>
                  <div className="font-mono font-bold text-zinc-900">
                    {selectedBatch.qty.toFixed(3)} MT
                  </div>
                </div>
              </div>
            )}
          </div>
        </SurfaceCard>
      </div>

      {/* Released Batches, Rejected / Hold Bags, & Re-QC Stock */}
      <SurfaceCard
        title="Quality Release & Hold Ledger"
        subtitle="Audit approved lots, held QC-rejected bags (clickable to re-inspect), and Re-QC cleared stock"
        action={
          <div className="no-scrollbar flex w-full overflow-x-auto rounded-xl border border-zinc-200 bg-zinc-50 p-1 sm:inline-flex sm:w-auto">
            <button
              type="button"
              onClick={() => setHistoryTab("approved")}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold sm:py-1 ${
                historyTab === "approved"
                  ? "bg-white text-zinc-950 shadow-2xs"
                  : "text-zinc-500"
              }`}
            >
              Approved ({approved.length})
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab("rejected")}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold sm:py-1 ${
                historyTab === "rejected"
                  ? "bg-white text-rose-700 shadow-2xs"
                  : "text-zinc-500"
              }`}
            >
              Rejected / Hold ({rejected.length})
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab("reqc")}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold sm:py-1 ${
                historyTab === "reqc"
                  ? "bg-white text-zinc-950 shadow-2xs"
                  : "text-zinc-500"
              }`}
            >
              Re-QC Ready ({reQc.length})
            </button>
          </div>
        }
      >
        {historyTab === "rejected" ? (
          rejected.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 py-8 text-center text-xs text-zinc-400">
              No bags currently rejected or held by Lab QC.
            </div>
          ) : (
            <>
              <div className="space-y-2.5 md:hidden">
                {rejected.map((b) => (
                  <div
                    key={b.id}
                    className="space-y-2 rounded-2xl border border-rose-200/80 bg-rose-50/40 p-3.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono font-bold text-zinc-950">
                          {b.barcodeNo}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          {b.batchNo} • {fmtDateGB(b.packedDate)}
                        </div>
                      </div>
                      <StatusBadge tone="rose">QC Rejected</StatusBadge>
                    </div>
                    <div className="text-zinc-700">
                      {b.size} • {b.qty.toFixed(3)} MT • {b.location}
                      {b.qcPurity != null ? ` • Tested ${b.qcPurity}%` : ""}
                    </div>
                    <div className="text-[11px] text-rose-800">
                      Reason: {b.qcRemarks || "-"}
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-rose-200/60 pt-2">
                      <span className="text-[11px] text-zinc-500">
                        {b.qcBy || "-"} • {fmtDateGB(b.qcDate)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void lookupBag(b.barcodeNo)}
                        className={ui.btnSecondary}
                      >
                        <RotateCcw className="h-3 w-3" />
                        Re-Inspect
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className={`hidden md:block ${ui.tableWrap}`}>
                <table className="w-full min-w-[920px] text-left">
                  <thead className={ui.thead}>
                    <tr>
                      <th className={ui.th}>Barcode</th>
                      <th className={ui.th}>Batch / Packed</th>
                      <th className={ui.th}>Spec &amp; Weight</th>
                      <th className={ui.th}>Tested %</th>
                      <th className={ui.th}>Rejection Reason</th>
                      <th className={ui.th}>QC By / Date</th>
                      <th className={ui.th}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rejected.map((b) => (
                      <tr key={b.id} className={ui.tr}>
                        <td className={`${ui.td} font-mono font-bold text-zinc-950`}>
                          {b.barcodeNo}
                        </td>
                        <td className={ui.td}>
                          <div className="font-mono text-xs">{b.batchNo}</div>
                          <div className="text-[11px] text-zinc-400">
                            {fmtDateGB(b.packedDate)}
                          </div>
                        </td>
                        <td className={ui.td}>
                          {b.size} • {b.qty.toFixed(3)} MT ({b.location})
                        </td>
                        <td className={`${ui.td} font-mono`}>
                          {b.qcPurity != null ? `${b.qcPurity}%` : "-"}
                        </td>
                        <td className={`${ui.td} max-w-[260px] text-xs text-rose-800`}>
                          {b.qcRemarks || "-"}
                        </td>
                        <td className={ui.td}>
                          <div className="text-xs">{b.qcBy || "-"}</div>
                          <div className="text-[11px] text-zinc-400">
                            {fmtDateGB(b.qcDate)}
                          </div>
                        </td>
                        <td className={ui.td}>
                          <button
                            type="button"
                            onClick={() => void lookupBag(b.barcodeNo)}
                            className={ui.btnSecondary}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Re-Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )
        ) : historyTab === "approved" ? (
          <>
            <div className="space-y-2.5 md:hidden">
              {approved.map((x) => (
                <div
                  key={x.batchId}
                  className="space-y-2 rounded-2xl border border-zinc-200/85 bg-zinc-50/50 p-3.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-bold text-zinc-950">
                        {x.first.lot}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {fmtDateGB(x.first.packedDate)} • {x.first.shift} /{" "}
                        {x.first.kiln}
                      </div>
                    </div>
                    <StatusBadge tone="emerald">
                      {x.first.quality}
                      {x.first.qcPurity != null
                        ? ` (${x.first.qcPurity}%)`
                        : ""}
                    </StatusBadge>
                  </div>
                  <div className="text-zinc-700">
                    {x.first.size} • {x.bagsCount} bags ({x.qty.toFixed(3)} MT)
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                    <span>
                      QC: {x.first.qcBy} • {fmtDateGB(x.first.qcDate)}
                    </span>
                    {x.attachment && (
                      <a
                        href={`/api/attachments/${x.attachment.id}`}
                        className="font-semibold text-teal-700 hover:underline"
                      >
                        {x.attachment.fileName}
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className={`hidden md:block ${ui.tableWrap}`}>
              <table className="w-full min-w-[920px] text-left">
                <thead className={ui.thead}>
                  <tr>
                    <th className={ui.th}>Final Lot</th>
                    <th className={ui.th}>Packed Date</th>
                    <th className={ui.th}>Shift / Kiln</th>
                    <th className={ui.th}>Spec &amp; Volume</th>
                    <th className={ui.th}>Purity %</th>
                    <th className={ui.th}>Final Grade</th>
                    <th className={ui.th}>QC By / Date</th>
                    <th className={ui.th}>Certificate</th>
                  </tr>
                </thead>
                <tbody>
                  {approved.map((x) => (
                    <tr key={x.batchId} className={ui.tr}>
                      <td className={`${ui.td} font-mono font-semibold text-zinc-950`}>
                        {x.first.lot}
                      </td>
                      <td className={ui.td}>{fmtDateGB(x.first.packedDate)}</td>
                      <td className={ui.td}>
                        {x.first.shift} / {x.first.kiln}
                      </td>
                      <td className={ui.td}>
                        {x.first.size} • {x.bagsCount} bags ({x.qty.toFixed(3)}{" "}
                        MT)
                      </td>
                      <td className={`${ui.td} font-mono font-semibold`}>
                        {x.first.qcPurity != null
                          ? `${x.first.qcPurity}%`
                          : "-"}
                      </td>
                      <td className={ui.td}>
                        <StatusBadge tone="emerald">
                          {x.first.quality}
                        </StatusBadge>
                      </td>
                      <td className={ui.td}>
                        <div className="text-xs text-zinc-900">
                          {x.first.qcBy}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {fmtDateGB(x.first.qcDate)}
                        </div>
                      </td>
                      <td className={ui.td}>
                        {x.attachment ? (
                          <a
                            href={`/api/attachments/${x.attachment.id}`}
                            className="text-xs font-semibold text-teal-700 hover:underline"
                          >
                            {x.attachment.fileName}
                          </a>
                        ) : (
                          <span className="text-xs text-zinc-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-2.5 md:hidden">
              {reQc.map((b) => (
                <div
                  key={b.id}
                  className="space-y-1.5 rounded-2xl border border-zinc-200/85 bg-zinc-50/50 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-zinc-950">
                      {b.barcodeNo}
                    </span>
                    <StatusBadge tone="teal">{b.quality}</StatusBadge>
                  </div>
                  <div className="text-zinc-700">
                    {b.size} • {b.qty.toFixed(3)} MT • {b.location}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-zinc-500">
                    <span className="font-mono">{b.lot}</span>
                    <span>
                      {b.qcPurity != null ? `${b.qcPurity}% • ` : ""}
                      {fmtDateGB(b.reQcCompletedDate)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <div className={`hidden md:block ${ui.tableWrap}`}>
              <table className="w-full min-w-[850px] text-left">
                <thead className={ui.thead}>
                  <tr>
                    <th className={ui.th}>Barcode</th>
                    <th className={ui.th}>New Quality</th>
                    <th className={ui.th}>Final Lot</th>
                    <th className={ui.th}>Spec / Weight</th>
                    <th className={ui.th}>Location</th>
                    <th className={ui.th}>Purity %</th>
                    <th className={ui.th}>Re-QC Date</th>
                  </tr>
                </thead>
                <tbody>
                  {reQc.map((b) => (
                    <tr key={b.id} className={ui.tr}>
                      <td className={`${ui.td} font-mono font-bold text-zinc-950`}>
                        {b.barcodeNo}
                      </td>
                      <td className={ui.td}>
                        <StatusBadge tone="teal">{b.quality}</StatusBadge>
                      </td>
                      <td className={`${ui.td} font-mono text-xs`}>{b.lot}</td>
                      <td className={ui.td}>
                        {b.size} • {b.qty.toFixed(3)} MT
                      </td>
                      <td className={ui.td}>{b.location}</td>
                      <td className={`${ui.td} font-mono`}>
                        {b.qcPurity != null ? `${b.qcPurity}%` : "-"}
                      </td>
                      <td className={ui.td}>{fmtDateGB(b.reQcCompletedDate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </SurfaceCard>
    </div>
  );
}
