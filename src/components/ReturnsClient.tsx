"use client";

import { useState } from "react";
import { Plus, RotateCcw, Upload } from "lucide-react";
import { fmtDateGB, RETURN_DISPOSITIONS } from "@/lib/quicklime";
import type { MasterSnapshot } from "@/lib/quicklime-server";
import {
  AlertBanner,
  KpiCard,
  PageHeader,
  SlideDrawer,
  StatusBadge,
  SurfaceCard,
  ui,
} from "@/components/ui";

interface EligibleDispatch {
  id: string;
  dispatchDate: string;
  vehicle: string;
  invoice: string;
  customer: string;
  poId: string;
  poNumber: string;
  qty: number;
  bagsCount: number;
}

interface ReturnRow {
  id: string;
  returnDate: string;
  originalInvoice: string;
  originalCustomer: string;
  returnVehicle: string;
  returnQty: number;
  finalQuality: string;
  disposition: string;
  newCustomer: string;
  newPoNumber: string;
  storageLocation: string;
  status: string;
  certificate: { id: string; fileName: string } | null;
}

export function ReturnsClient({
  master,
  initialEligible,
  initialReturns,
  openPOs,
  today,
}: {
  master: MasterSnapshot;
  initialEligible: EligibleDispatch[];
  initialReturns: ReturnRow[];
  openPOs: Array<{
    id: string;
    poNumber: string;
    customerName: string;
    destination: string;
    qty: number;
  }>;
  today: string;
}) {
  const [eligible, setEligible] = useState<EligibleDispatch[]>(initialEligible);
  const [returns, setReturns] = useState<ReturnRow[]>(initialReturns);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const defaultQc =
    master.qualityTeam.find((q) => q.id === master.defaultQualityControllerId)
      ?.name ?? "";

  const [dispatchBatchId, setDispatchBatchId] = useState(
    initialEligible[0]?.id ?? ""
  );
  const [rejectedDate, setRejectedDate] = useState(today);
  const [returnDate, setReturnDate] = useState(today);
  const [returnVehicle, setReturnVehicle] = useState(
    initialEligible[0]?.vehicle ?? ""
  );
  const [rejectionReason, setRejectionReason] = useState("");
  const [customerResult, setCustomerResult] = useState("");
  const [returnWeight, setReturnWeight] = useState(
    initialEligible[0] ? initialEligible[0].qty.toFixed(3) : ""
  );
  const [qcDate, setQcDate] = useState(today);
  const [qcBy, setQcBy] = useState(defaultQc);
  const [purity, setPurity] = useState("");
  const [finalQuality, setFinalQuality] = useState(master.qualities[0] ?? "");
  const [disposition, setDisposition] = useState<string>(RETURN_DISPOSITIONS[0]);
  const [storageLocation, setStorageLocation] = useState(
    master.locations[0] ?? ""
  );
  const [newPoId, setNewPoId] = useState("");
  const [newInvoice, setNewInvoice] = useState("");
  const [newDestination, setNewDestination] = useState("");
  const [handledBy, setHandledBy] = useState("");
  const [remarks, setRemarks] = useState("");
  const [cert, setCert] = useState<{ id: string; fileName: string } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function reload() {
    const res = await fetch("/api/returns");
    if (!res.ok) return;
    const data = (await res.json()) as {
      eligibleDispatches: EligibleDispatch[];
      returns: ReturnRow[];
    };
    setEligible(data.eligibleDispatches);
    setReturns(data.returns);
    setDispatchBatchId(data.eligibleDispatches[0]?.id ?? "");
  }

  async function uploadCert(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", "return");
    const res = await fetch("/api/attachments", { method: "POST", body: fd });
    const data = (await res.json()) as {
      attachment?: { id: string; fileName: string };
      error?: string;
    };
    if (!res.ok || !data.attachment) {
      setError(data.error || "Upload failed.");
      return;
    }
    setCert(data.attachment);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const res = await fetch("/api/returns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dispatchBatchId,
        rejectedDate,
        returnDate,
        returnVehicle,
        rejectionReason,
        customerQualityResult: customerResult,
        returnWeighbridgeWeight: Number(returnWeight),
        qcDate,
        qcBy,
        purity: Number(purity),
        finalQuality,
        qcRemarks: remarks,
        disposition,
        storageLocation,
        newPoId,
        newInvoice,
        newDestination,
        handledBy,
        remarks,
        certificateAttachmentId: cert?.id ?? null,
      }),
    });
    const data = (await res.json()) as { status?: string; error?: string };
    if (!res.ok) {
      setError(data.error || "Failed to save return.");
      return;
    }
    setNotice(`Customer return recorded (${data.status}).`);
    setRejectionReason("");
    setPurity("");
    setCert(null);
    setDrawerOpen(false);
    await reload();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Logistics & Yard"
        title="Customer Returns & Rejection Disposition"
        description="Log post-delivery customer rejections through lab Re-QC and either return bags to storage or divert them to another Customer PO."
        actions={
          <button
            type="button"
            onClick={() => {
              setError(null);
              setDrawerOpen(true);
            }}
            className={ui.btnTeal}
          >
            <Plus className="h-3.5 w-3.5" />
            Record Customer Return
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
        <KpiCard
          label="Eligible Approved Dispatches"
          value={eligible.length}
          tone="zinc"
          icon={<RotateCcw className="h-4 w-4" />}
        />
        <KpiCard
          label="Recorded Return Cases"
          value={returns.length}
          tone={returns.length > 0 ? "amber" : "emerald"}
          icon={<RotateCcw className="h-4 w-4" />}
        />
      </div>

      <AlertBanner type="success" message={notice} />

      <SurfaceCard title="Return & Disposition Register">
        <div className="space-y-2.5 md:hidden">
          {returns.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 py-8 text-center text-xs text-zinc-400">
              No customer returns logged yet.
            </div>
          ) : (
            returns.map((r) => (
              <div
                key={r.id}
                className="space-y-1.5 rounded-2xl border border-zinc-200/85 bg-zinc-50/50 p-3.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-zinc-950">
                      {r.originalInvoice}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      {fmtDateGB(r.returnDate)} • {r.originalCustomer}
                    </div>
                  </div>
                  <StatusBadge tone="amber">{r.status}</StatusBadge>
                </div>
                <div className="text-zinc-700">
                  {r.returnVehicle} • {r.returnQty.toFixed(3)} MT •{" "}
                  {r.finalQuality}
                </div>
                <div className="flex items-center justify-between text-[11px] text-zinc-500">
                  <span>
                    {r.disposition}: {r.newCustomer || r.storageLocation || "-"}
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
            ))
          )}
        </div>

        <div className={`hidden md:block ${ui.tableWrap}`}>
          <table className="w-full min-w-[920px] text-left">
            <thead className={ui.thead}>
              <tr>
                <th className={ui.th}>Return Date</th>
                <th className={ui.th}>Original Invoice &amp; Customer</th>
                <th className={ui.th}>Vehicle &amp; Qty</th>
                <th className={ui.th}>Re-QC Grade</th>
                <th className={ui.th}>Disposition Target</th>
                <th className={ui.th}>Status</th>
                <th className={ui.th}>Cert</th>
              </tr>
            </thead>
            <tbody>
              {returns.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-xs text-zinc-400"
                  >
                    No customer returns logged yet.
                  </td>
                </tr>
              ) : (
                returns.map((r) => (
                  <tr key={r.id} className={ui.tr}>
                    <td className={ui.td}>{fmtDateGB(r.returnDate)}</td>
                    <td className={ui.td}>
                      <div className="font-mono font-semibold text-zinc-950">
                        {r.originalInvoice}
                      </div>
                      <div className="text-xs text-zinc-500">
                        {r.originalCustomer}
                      </div>
                    </td>
                    <td className={ui.td}>
                      <div className="font-mono">{r.returnVehicle}</div>
                      <div className="font-mono text-xs text-zinc-500">
                        {r.returnQty.toFixed(3)} MT
                      </div>
                    </td>
                    <td className={ui.td}>
                      <StatusBadge tone="teal">{r.finalQuality}</StatusBadge>
                    </td>
                    <td className={ui.td}>
                      <div className="text-xs font-medium text-zinc-900">
                        {r.disposition}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {r.newCustomer || r.storageLocation || "-"}
                      </div>
                    </td>
                    <td className={ui.td}>
                      <StatusBadge tone="amber">{r.status}</StatusBadge>
                    </td>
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </SurfaceCard>

      <SlideDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Process Customer Return & Re-QC"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <AlertBanner type="error" message={error} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={ui.label}>Original Approved Dispatch</label>
              <select
                value={dispatchBatchId}
                onChange={(e) => {
                  setDispatchBatchId(e.target.value);
                  const found = eligible.find((x) => x.id === e.target.value);
                  if (found) {
                    setReturnVehicle(found.vehicle);
                    setReturnWeight(found.qty.toFixed(3));
                  }
                }}
                className={ui.select}
              >
                <option value="">Select dispatch</option>
                {eligible.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.invoice || "No Invoice"} • {d.vehicle} • {d.customer} (
                    {d.qty.toFixed(3)} MT)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Customer Rejected Date</label>
              <input
                type="date"
                value={rejectedDate}
                onChange={(e) => setRejectedDate(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Return / Diverted Date</label>
              <input
                type="date"
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Return Truck No.</label>
              <input
                type="text"
                value={returnVehicle}
                onChange={(e) => setReturnVehicle(e.target.value.toUpperCase())}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Return Weighbridge MT</label>
              <input
                type="number"
                step="0.001"
                value={returnWeight}
                onChange={(e) => setReturnWeight(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Rejection Reason</label>
              <input
                type="text"
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Customer Test Result</label>
              <input
                type="text"
                value={customerResult}
                onChange={(e) => setCustomerResult(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Disposition</label>
              <select
                value={disposition}
                onChange={(e) => setDisposition(e.target.value)}
                className={ui.select}
              >
                {RETURN_DISPOSITIONS.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Re-QC Date</label>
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
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Re-QC Purity CaO %</label>
              <input
                type="number"
                step="0.01"
                value={purity}
                onChange={(e) => setPurity(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Final Quality</label>
              <select
                value={finalQuality}
                onChange={(e) => setFinalQuality(e.target.value)}
                className={ui.select}
              >
                {master.qualities.map((q) => (
                  <option key={q}>{q}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Plant Storage (If Unloading)</label>
              <select
                value={storageLocation}
                onChange={(e) => setStorageLocation(e.target.value)}
                className={ui.select}
              >
                {master.locations.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>New Customer PO (If Diverting)</label>
              <select
                value={newPoId}
                onChange={(e) => {
                  setNewPoId(e.target.value);
                  const po = openPOs.find((p) => p.id === e.target.value);
                  if (po) setNewDestination(po.destination);
                }}
                className={ui.select}
              >
                <option value="">Optional</option>
                {openPOs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.customerName} • {p.poNumber}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>New Invoice No.</label>
              <input
                type="text"
                value={newInvoice}
                onChange={(e) => setNewInvoice(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>New Destination</label>
              <input
                type="text"
                value={newDestination}
                onChange={(e) => setNewDestination(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Handled By</label>
              <input
                type="text"
                value={handledBy}
                onChange={(e) => setHandledBy(e.target.value)}
                className={ui.input}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={ui.label}>Re-QC &amp; Disposition Remarks</label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className={ui.input}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100">
              <Upload className="h-3.5 w-3.5 text-teal-700" />
              <span>{cert ? cert.fileName : "Attach Re-QC Certificate"}</span>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadCert(f);
                }}
                className="hidden"
              />
            </label>
            <button type="submit" className={ui.btnTeal}>
              Save Customer Return
            </button>
          </div>
        </form>
      </SlideDrawer>
    </div>
  );
}
