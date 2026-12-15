"use client";

import { useState } from "react";
import { CheckCircle2, ShieldAlert, ShieldCheck, Upload } from "lucide-react";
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

interface DispatchQcBatch {
  id: string;
  truckBatchId: string;
  dispatchDate: string;
  vehicle: string;
  invoice: string;
  customer: string;
  sizeMix: string;
  bagsCount: number;
  packingTotalQty: number;
  lotsCount: number;
  qcStatus: string;
  dispatchQcDate: string;
  dispatchQcBy: string;
  dispatchQcRemarks: string;
  certificate: { id: string; fileName: string; sizeBytes: number } | null;
}

export function DispatchQcClient({
  master,
  initialPending,
  initialHistory,
  today,
}: {
  master: MasterSnapshot;
  initialPending: DispatchQcBatch[];
  initialHistory: DispatchQcBatch[];
  today: string;
}) {
  const [pending, setPending] = useState<DispatchQcBatch[]>(initialPending);
  const [history, setHistory] = useState<DispatchQcBatch[]>(initialHistory);

  const defaultQc =
    master.qualityTeam.find((q) => q.id === master.defaultQualityControllerId)
      ?.name ??
    master.qualityTeam.find((q) => q.active)?.name ??
    "";

  const [formState, setFormState] = useState<
    Record<
      string,
      {
        qcDate: string;
        qcBy: string;
        remarks: string;
        cert: { id: string; fileName: string } | null;
      }
    >
  >({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function reload() {
    const res = await fetch("/api/dispatch-qc");
    if (!res.ok) return;
    const data = (await res.json()) as {
      pending: DispatchQcBatch[];
      history: DispatchQcBatch[];
    };
    setPending(data.pending);
    setHistory(data.history);
  }

  function getCardState(id: string) {
    return (
      formState[id] ?? {
        qcDate: today,
        qcBy: defaultQc,
        remarks: "",
        cert: null,
      }
    );
  }

  async function uploadCert(batchId: string, file: File) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", "dispatch");
    const res = await fetch("/api/attachments", { method: "POST", body: fd });
    const data = (await res.json()) as {
      attachment?: { id: string; fileName: string };
      error?: string;
    };
    if (!res.ok || !data.attachment) {
      setError(data.error || "Certificate upload failed.");
      return;
    }
    const cur = getCardState(batchId);
    setFormState((prev) => ({
      ...prev,
      [batchId]: { ...cur, cert: data.attachment! },
    }));
  }

  async function finalize(batchId: string, decision: "Approved" | "Rejected") {
    setError(null);
    setNotice(null);
    const cur = getCardState(batchId);
    const res = await fetch("/api/dispatch-qc", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        batchId,
        decision,
        qcDate: cur.qcDate,
        qcBy: cur.qcBy,
        remarks: cur.remarks,
        certificateAttachmentId: cur.cert?.id ?? null,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "Dispatch QC failed.");
      return;
    }
    setNotice(
      decision === "Approved"
        ? "Gate Dispatch approved. PO balance and stock updated."
        : "Dispatch rejected at gate. Bags moved back into Batch QC Re-QC queue."
    );
    await reload();
  }

  const approvedCount = history.filter((h) => h.qcStatus === "Approved").length;
  const rejectedCount = history.filter((h) => h.qcStatus === "Rejected").length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Logistics & Yard"
        title="Gate Dispatch Inspection"
        description="Inspect covered trucks at plant exit before release. Gate rejections return loaded bags automatically to Lab Re-QC."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          label="Pending Gate Inspection"
          value={pending.length}
          tone={pending.length > 0 ? "amber" : "emerald"}
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <KpiCard
          label="Released Trucks"
          value={approvedCount}
          tone="emerald"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KpiCard
          label="Rejected at Gate"
          value={rejectedCount}
          tone="rose"
          icon={<ShieldAlert className="h-4 w-4" />}
        />
      </div>

      <AlertBanner type="error" message={error} />
      <AlertBanner type="success" message={notice} />

      <SurfaceCard
        title="Trucks Awaiting Gate Sign-off"
        subtitle="Inspect tarpaulin sealing, weighbridge variance, and dispatch docs"
      >
        {pending.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-200 py-8 text-center text-xs text-zinc-400">
            All loaded trucks have been inspected.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {pending.map((b) => {
              const st = getCardState(b.id);
              return (
                <div
                  key={b.id}
                  className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50/50 p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-base font-bold text-zinc-950">
                        {b.vehicle}
                      </div>
                      <div className="text-xs text-zinc-500">
                        {fmtDateGB(b.dispatchDate)} • {b.customer}
                      </div>
                    </div>
                    <StatusBadge tone="amber">Pending</StatusBadge>
                  </div>
                  <div className="text-xs font-medium text-zinc-700">
                    {b.bagsCount} bags ({b.packingTotalQty.toFixed(3)} MT) •{" "}
                    {b.invoice || "No Invoice"}
                  </div>

                  <div>
                    <label className={ui.label}>QC Date</label>
                    <input
                      type="date"
                      value={st.qcDate}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          [b.id]: { ...st, qcDate: e.target.value },
                        }))
                      }
                      className={ui.input}
                    />
                  </div>
                  <div>
                    <label className={ui.label}>Quality Controller</label>
                    <select
                      value={st.qcBy}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          [b.id]: { ...st, qcBy: e.target.value },
                        }))
                      }
                      className={ui.select}
                    >
                      <option value="">Select controller</option>
                      {master.qualityTeam
                        .filter((q) => q.active)
                        .map((q) => (
                          <option key={q.id} value={q.name}>
                            {q.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className={ui.label}>Inspection Remarks</label>
                    <textarea
                      rows={2}
                      value={st.remarks}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          [b.id]: { ...st, remarks: e.target.value },
                        }))
                      }
                      className={ui.input}
                    />
                  </div>
                  <div>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50">
                      <Upload className="h-3 w-3 text-teal-700" />
                      <span>
                        {st.cert ? st.cert.fileName : "Attach Gate Cert"}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.doc,.docx"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void uploadCert(b.id, f);
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => finalize(b.id, "Approved")}
                      className={`${ui.btnTeal} flex-1`}
                    >
                      Approve Gate
                    </button>
                    <button
                      type="button"
                      onClick={() => finalize(b.id, "Rejected")}
                      className={`${ui.btnDanger} flex-1`}
                    >
                      Reject Truck
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SurfaceCard>

      <SurfaceCard title="Gate Inspection History">
        <div className="space-y-2.5 md:hidden">
          {history.map((r) => (
            <div
              key={r.id}
              className="space-y-1.5 rounded-2xl border border-zinc-200/85 bg-zinc-50/50 p-3.5 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono font-bold text-zinc-950">
                    {r.vehicle}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {fmtDateGB(r.dispatchDate)} • {r.customer}
                  </div>
                </div>
                <StatusBadge
                  tone={r.qcStatus === "Approved" ? "emerald" : "rose"}
                >
                  {r.qcStatus}
                </StatusBadge>
              </div>
              <div className="text-zinc-700">
                {r.sizeMix} • {r.bagsCount} bags ({r.packingTotalQty.toFixed(3)}{" "}
                MT)
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                <span>
                  {r.dispatchQcBy} • {fmtDateGB(r.dispatchQcDate)}
                </span>
                {r.certificate && (
                  <a
                    href={`/api/attachments/${r.certificate.id}`}
                    className="font-semibold text-teal-700 hover:underline"
                  >
                    {r.certificate.fileName}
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
                <th className={ui.th}>Date &amp; Truck</th>
                <th className={ui.th}>Invoice / Customer</th>
                <th className={ui.th}>Load Mix</th>
                <th className={ui.th}>Decision</th>
                <th className={ui.th}>QC By / Date</th>
                <th className={ui.th}>Remarks</th>
                <th className={ui.th}>Certificate</th>
              </tr>
            </thead>
            <tbody>
              {history.map((r) => (
                <tr key={r.id} className={ui.tr}>
                  <td className={ui.td}>
                    <div className="font-mono font-semibold text-zinc-950">
                      {r.vehicle}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {fmtDateGB(r.dispatchDate)}
                    </div>
                  </td>
                  <td className={ui.td}>
                    <div className="font-medium text-zinc-900">{r.customer}</div>
                    <div className="font-mono text-xs text-zinc-500">
                      {r.invoice || "-"}
                    </div>
                  </td>
                  <td className={ui.td}>
                    {r.sizeMix} • {r.bagsCount} bags ({r.packingTotalQty.toFixed(3)}{" "}
                    MT)
                  </td>
                  <td className={ui.td}>
                    <StatusBadge
                      tone={r.qcStatus === "Approved" ? "emerald" : "rose"}
                    >
                      {r.qcStatus}
                    </StatusBadge>
                  </td>
                  <td className={ui.td}>
                    <div>{r.dispatchQcBy}</div>
                    <div className="text-[11px] text-zinc-400">
                      {fmtDateGB(r.dispatchQcDate)}
                    </div>
                  </td>
                  <td className={ui.td}>{r.dispatchQcRemarks}</td>
                  <td className={ui.td}>
                    {r.certificate ? (
                      <a
                        href={`/api/attachments/${r.certificate.id}`}
                        className="text-xs font-semibold text-teal-700 hover:underline"
                      >
                        {r.certificate.fileName}
                      </a>
                    ) : (
                      <span className="text-zinc-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SurfaceCard>
    </div>
  );
}
