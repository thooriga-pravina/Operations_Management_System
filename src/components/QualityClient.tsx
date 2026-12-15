"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  FlaskConical,
  Upload,
} from "lucide-react";
import { fmtDateGB } from "@/lib/quicklime";
import type { MasterSnapshot } from "@/lib/quicklime-server";
import {
  AlertBanner,
  KpiCard,
  PageHeader,
  StatusBadge,
  SurfaceCard,
  ui,
} from "@/components/ui";

interface QualityBatch {
  batchId: string;
  batchNo: string;
  approved: boolean;
  bagsCount: number;
  qty: number;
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

interface ReQcBag {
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

export function QualityClient({
  master,
  initialPending,
  initialApproved,
  initialReQc,
  today,
}: {
  master: MasterSnapshot;
  initialPending: QualityBatch[];
  initialApproved: QualityBatch[];
  initialReQc: ReQcBag[];
  today: string;
}) {
  const [pending, setPending] = useState<QualityBatch[]>(initialPending);
  const [approved, setApproved] = useState<QualityBatch[]>(initialApproved);
  const [reQc, setReQc] = useState<ReQcBag[]>(initialReQc);
  const [historyTab, setHistoryTab] = useState<"approved" | "reqc">("approved");

  const defaultQc =
    master.qualityTeam.find((q) => q.id === master.defaultQualityControllerId)
      ?.name ??
    master.qualityTeam.find((q) => q.active)?.name ??
    "";

  const [selectedBatchId, setSelectedBatchId] = useState(
    initialPending[0]?.batchId ?? ""
  );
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

  async function reload() {
    const res = await fetch("/api/quality");
    if (!res.ok) return;
    const data = (await res.json()) as {
      pendingBatches: QualityBatch[];
      approvedBatches: QualityBatch[];
      reQcAvailable: ReQcBag[];
    };
    setPending(data.pendingBatches);
    setApproved(data.approvedBatches);
    setReQc(data.reQcAvailable);
    setSelectedBatchId(data.pendingBatches[0]?.batchId ?? "");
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

  async function handleFinalize() {
    setError(null);
    setNotice(null);
    if (!selectedBatchId) {
      setError("Select a pending packing batch.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/quality", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId: selectedBatchId,
          qcDate,
          qcBy,
          qcPurity,
          quality,
          qcRemarks,
          qcAttachmentId: attachment?.id ?? null,
        }),
      });
      const data = (await res.json()) as {
        finalLot?: string;
        updatedCount?: number;
        isReQc?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to finalize quality.");
        return;
      }
      setNotice(
        `${data.isReQc ? "Re-QC completed" : "Quality finalized"} for ${data.updatedCount} bag(s). Final Lot: ${data.finalLot}`
      );
      setQcPurity("");
      setQcRemarks("");
      setAttachment(null);
      await reload();
    } finally {
      setSaving(false);
    }
  }

  const selectedBatch =
    pending.find((b) => b.batchId === selectedBatchId) ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Production & Lab"
        title="Laboratory Quality Workbench"
        description="Inspect pending packing and rejected dispatch batches, record tested CaO purity, attach certificates, and release final lot codes."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          label="Pending Queue"
          value={pending.length}
          tone={pending.length > 0 ? "amber" : "emerald"}
          icon={<FlaskConical className="h-4 w-4" />}
        />
        <KpiCard
          label="Approved Batches"
          value={approved.length}
          tone="emerald"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KpiCard
          label="Re-QC Ready Bags"
          value={reQc.length}
          tone="teal"
          icon={<FileText className="h-4 w-4" />}
        />
      </div>

      {/* Split Lab Queue + Inspector */}
      <div className="grid gap-6 lg:grid-cols-12">
        <SurfaceCard
          title="Inspection Queue"
          subtitle="Select a batch to test and classify"
          className="lg:col-span-4"
        >
          {pending.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 py-8 text-center text-xs text-zinc-400">
              All batches have been inspected.
            </div>
          ) : (
            <div className="space-y-2">
              {pending.map((x) => {
                const active = x.batchId === selectedBatchId;
                return (
                  <button
                    key={x.batchId}
                    type="button"
                    onClick={() => setSelectedBatchId(x.batchId)}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      active
                        ? "border-teal-600 bg-teal-50/70"
                        : "border-zinc-200 bg-white hover:border-zinc-300"
                    }`}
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
                      {x.first.size} • {x.bagsCount} bags ({x.qty.toFixed(3)}{" "}
                      MT)
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">
                      Packed {fmtDateGB(x.first.packedDate)} • {x.first.kiln}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </SurfaceCard>

        <SurfaceCard
          title={
            selectedBatch
              ? `Inspecting Batch ${selectedBatch.batchNo}`
              : "Lab Inspection Form"
          }
          subtitle="Purity and classification sync automatically across every bag QR and barcode in the batch"
          className="lg:col-span-8"
        >
          <div className="space-y-4">
            <AlertBanner type="error" message={error} />
            <AlertBanner
              type="success"
              message={notice}
              action={
                <Link href="/dispatch" className={ui.btnTeal}>
                  Load Approved Stock
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />

            {selectedBatch?.first.reQcRequired && (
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
                  value={qcDate}
                  onChange={(e) => setQcDate(e.target.value)}
                  className={ui.input}
                />
              </div>
              <div>
                <label className={ui.label}>Quality Controller</label>
                <select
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
                <label className={ui.label}>Lab Remarks</label>
                <input
                  type="text"
                  value={qcRemarks}
                  onChange={(e) => setQcRemarks(e.target.value)}
                  placeholder="Inspection observations..."
                  className={ui.input}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200/80 bg-zinc-50 px-4 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100">
                  <Upload className="h-3.5 w-3.5 text-teal-700" />
                  <span>
                    {uploading ? "Uploading..." : "Attach Certificate (PDF/Office)"}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx"
                    onChange={handleFileUpload}
                    disabled={uploading}
                    className="hidden"
                  />
                </label>
                {attachment && (
                  <StatusBadge tone="emerald">
                    {attachment.fileName} ({(attachment.sizeBytes / 1024).toFixed(1)} KB)
                  </StatusBadge>
                )}
              </div>

              <button
                type="button"
                onClick={handleFinalize}
                disabled={saving || !selectedBatch}
                className={ui.btnTeal}
              >
                {saving ? "Releasing..." : "Finalize Quality & Release Lot"}
              </button>
            </div>

            {selectedBatch && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-2.5 text-xs">
                  <span className="text-[10px] uppercase text-zinc-400">Batch</span>
                  <div className="font-mono font-bold text-zinc-900">
                    {selectedBatch.batchNo}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-2.5 text-xs">
                  <span className="text-[10px] uppercase text-zinc-400">Size</span>
                  <div className="font-semibold text-zinc-900">
                    {selectedBatch.first.size}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-2.5 text-xs">
                  <span className="text-[10px] uppercase text-zinc-400">Bags</span>
                  <div className="font-mono font-bold text-zinc-900">
                    {selectedBatch.bagsCount}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-2.5 text-xs">
                  <span className="text-[10px] uppercase text-zinc-400">Quantity</span>
                  <div className="font-mono font-bold text-zinc-900">
                    {selectedBatch.qty.toFixed(3)} MT
                  </div>
                </div>
              </div>
            )}
          </div>
        </SurfaceCard>
      </div>

      {/* Released Batches & Re-QC Stock */}
      <SurfaceCard
        title="Quality Release Ledger"
        subtitle="Audit approved laboratory lots and dispatch-rejected stock cleared via Re-QC"
        action={
          <div className="no-scrollbar flex w-full overflow-x-auto rounded-xl border border-zinc-200 bg-zinc-50 p-1 sm:inline-flex sm:w-auto">
            <button
              type="button"
              onClick={() => setHistoryTab("approved")}
              className={`flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold sm:flex-none sm:py-1 ${
                historyTab === "approved"
                  ? "bg-white text-zinc-950 shadow-2xs"
                  : "text-zinc-500"
              }`}
            >
              Approved History ({approved.length})
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab("reqc")}
              className={`flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold sm:flex-none sm:py-1 ${
                historyTab === "reqc"
                  ? "bg-white text-zinc-950 shadow-2xs"
                  : "text-zinc-500"
              }`}
            >
              Re-QC Available ({reQc.length})
            </button>
          </div>
        }
      >
        {historyTab === "approved" ? (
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
                      {x.first.qcPurity != null ? ` (${x.first.qcPurity}%)` : ""}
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
                      {x.first.size} • {x.bagsCount} bags ({x.qty.toFixed(3)} MT)
                    </td>
                    <td className={`${ui.td} font-mono font-semibold`}>
                      {x.first.qcPurity != null ? `${x.first.qcPurity}%` : "-"}
                    </td>
                    <td className={ui.td}>
                      <StatusBadge tone="emerald">{x.first.quality}</StatusBadge>
                    </td>
                    <td className={ui.td}>
                      <div className="text-xs text-zinc-900">{x.first.qcBy}</div>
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
