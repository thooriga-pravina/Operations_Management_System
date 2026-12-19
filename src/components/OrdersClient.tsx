"use client";

import { useState } from "react";
import { ClipboardList, GitBranch, Plus, UserPlus, Users } from "lucide-react";
import { fmtDateGB } from "@/lib/quicklime";
import type { MasterSnapshot } from "@/lib/quicklime-server";
import {
  AlertBanner,
  KpiCard,
  PageHeader,
  ProgressBar,
  SlideDrawer,
  StatusBadge,
  SurfaceCard,
  ui,
} from "@/components/ui";

interface CustomerRow {
  id: string;
  code: string;
  name: string;
  destination: string;
  contact: string;
  phone: string;
  gst: string;
  active: boolean;
}

interface PoRow {
  id: string;
  poDate: string;
  poReceivedDate: string;
  poApprovedDate: string;
  customerId: string;
  customerName: string;
  poNumber: string;
  revCount: number;
  size: string;
  quality: string;
  qty: number;
  originalQty: number;
  approved: number;
  pending: number;
  balance: number;
  dueDate: string;
  destination: string;
  marketing: string;
  remarks: string;
  status: string;
  revisions: Array<{
    id: string;
    revisionNo: number;
    date: string;
    previousSize: string;
    newSize: string;
    previousQty: number;
    newQty: number;
    previousDue: string;
    newDue: string;
    reason: string;
    status: string;
    requestedBy: string;
    reviewedBy: string;
    reviewedAt: string;
    reviewReason: string;
  }>;
}

export function OrdersClient({
  master,
  initialCustomers,
  initialPOs,
  today,
  readOnly = false,
  userRole = "dispatch",
}: {
  master: MasterSnapshot;
  initialCustomers: CustomerRow[];
  initialPOs: PoRow[];
  today: string;
  readOnly?: boolean;
  userRole?: string;
}) {
  const [customers, setCustomers] = useState<CustomerRow[]>(initialCustomers);
  const [pos, setPos] = useState<PoRow[]>(initialPOs);
  const [tab, setTab] = useState<"pos" | "customers" | "revisions">("pos");
  const [drawer, setDrawer] = useState<null | "customer" | "po" | "revise">(
    null
  );

  const [custCode, setCustCode] = useState("");
  const [custName, setCustName] = useState("");
  const [custDest, setCustDest] = useState("");
  const [custContact, setCustContact] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [custGst, setCustGst] = useState("");

  const [poCustomerId, setPoCustomerId] = useState(
    initialCustomers.find((c) => c.active)?.id ?? ""
  );
  const [poNumber, setPoNumber] = useState("");
  const [poDate, setPoDate] = useState(today);
  const [poReceivedDate, setPoReceivedDate] = useState(today);
  const [poApprovedDate, setPoApprovedDate] = useState(today);
  const [poSize, setPoSize] = useState(master.sizes[0] ?? "");
  const [poQuality, setPoQuality] = useState(master.qualities[0] ?? "");
  const [poQty, setPoQty] = useState("");
  const [poDue, setPoDue] = useState("");
  const [poDest, setPoDest] = useState("");
  const [poMarketing, setPoMarketing] = useState("");
  const [poRemarks, setPoRemarks] = useState("");

  const [revPoId, setRevPoId] = useState("");
  const [revSize, setRevSize] = useState(master.sizes[0] ?? "");
  const [revQty, setRevQty] = useState("");
  const [revDate] = useState(today);
  const [revDue, setRevDue] = useState("");
  const [revReason, setRevReason] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function reload() {
    const res = await fetch("/api/orders");
    if (!res.ok) return;
    const data = (await res.json()) as {
      customers: CustomerRow[];
      purchaseOrders: PoRow[];
    };
    setCustomers(data.customers);
    setPos(data.purchaseOrders);
  }

  async function postOrderAction(payload: Record<string, unknown>, msg: string) {
    setError(null);
    setNotice(null);
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "Action failed.");
      return false;
    }
    setNotice(msg);
    setDrawer(null);
    await reload();
    return true;
  }

  async function handleAddCustomer(e: React.FormEvent) {
    e.preventDefault();
    const ok = await postOrderAction(
      {
        action: "createCustomer",
        code: custCode,
        name: custName,
        destination: custDest,
        contact: custContact,
        phone: custPhone,
        gst: custGst,
      },
      "Customer account added."
    );
    if (ok) {
      setCustCode("");
      setCustName("");
      setCustDest("");
      setCustContact("");
      setCustPhone("");
      setCustGst("");
    }
  }

  async function handleSavePO(e: React.FormEvent) {
    e.preventDefault();
    const ok = await postOrderAction(
      {
        action: "createPO",
        customerId: poCustomerId,
        poNumber,
        poDate,
        poReceivedDate,
        poApprovedDate,
        size: poSize,
        quality: poQuality,
        qty: poQty,
        dueDate: poDue,
        destination: poDest,
        marketing: poMarketing,
        remarks: poRemarks,
      },
      `Customer PO ${poNumber} created.`
    );
    if (ok) {
      setPoNumber("");
      setPoQty("");
      setPoRemarks("");
    }
  }

  async function handleRevisePO(e: React.FormEvent) {
    e.preventDefault();
    const ok = await postOrderAction(
      {
        action: "requestPOEdit",
        poId: revPoId,
        size: revSize,
        qty: revQty,
        revDate,
        dueDate: revDue,
        reason: revReason,
      },
      "PO edit request submitted for Admin approval."
    );
    if (ok) {
      setRevReason("");
    }
  }

  async function reviewPOEdit(
    revisionId: string,
    action: "approvePOEdit" | "rejectPOEdit"
  ) {
    let reviewReason = "";
    if (action === "rejectPOEdit") {
      reviewReason = window.prompt("Enter rejection reason:")?.trim() ?? "";
      if (!reviewReason) return;
    }
    const ok = await postOrderAction(
      { action, revisionId, reviewReason },
      action === "approvePOEdit"
        ? "PO edit approved and applied."
        : "PO edit rejected."
    );
    if (ok) await reload();
  }

  async function toggleCustomer(id: string) {
    await fetch("/api/orders", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggleCustomer", id }),
    });
    await reload();
  }

  async function deleteCustomer(id: string) {
    setError(null);
    const res = await fetch(
      `/api/orders?customerId=${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "Failed to delete customer.");
      return;
    }
    await reload();
  }

  const totalOpen = pos.filter((r) =>
    ["Open", "Partially Supplied"].includes(r.status)
  ).length;
  const totalQty = pos.reduce((s, r) => s + r.qty, 0);
  const totalApproved = pos.reduce((s, r) => s + r.approved, 0);
  const totalBalance = pos
    .filter((r) => !["Cancelled", "Closed"].includes(r.status))
    .reduce((s, r) => s + Math.max(0, r.balance), 0);

  const selectedRevPo = pos.find((p) => p.id === revPoId) ?? null;
  const proposedQty = Number(revQty);
  const proposedBalance =
    selectedRevPo && proposedQty > 0
      ? proposedQty - selectedRevPo.approved
      : null;
  const allRevisions = pos.flatMap((p) =>
    p.revisions.map((r) => ({
      ...r,
      customerName: p.customerName,
      poNumber: p.poNumber,
    }))
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Commercial"
        title="Customer Orders & Account Directory"
        description="Track Purchase Orders, revision chronology, and approved gate deliveries per customer contract."
        actions={
          readOnly ? (
            <StatusBadge tone="amber">Read-Only Management View</StatusBadge>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setDrawer("customer");
                }}
                className={ui.btnSecondary}
              >
                <UserPlus className="h-3.5 w-3.5" />
                New Customer
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setDrawer("revise");
                }}
                className={ui.btnSecondary}
              >
                <GitBranch className="h-3.5 w-3.5" />
                Edit PO
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setDrawer("po");
                }}
                className={ui.btnTeal}
              >
                <Plus className="h-3.5 w-3.5" />
                Create PO
              </button>
            </>
          )
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <KpiCard
          label="Open / Active POs"
          value={totalOpen}
          tone="teal"
          icon={<ClipboardList className="h-4 w-4" />}
        />
        <KpiCard
          label="Total Contracted MT"
          value={`${totalQty.toFixed(3)} MT`}
          tone="zinc"
          icon={<ClipboardList className="h-4 w-4" />}
        />
        <KpiCard
          label="Supplied (Gate QC)"
          value={`${totalApproved.toFixed(3)} MT`}
          tone="emerald"
          icon={<ClipboardList className="h-4 w-4" />}
        />
        <KpiCard
          label="Open Order Balance"
          value={`${totalBalance.toFixed(3)} MT`}
          tone="amber"
          icon={<Users className="h-4 w-4" />}
        />
      </div>

      <AlertBanner type="error" message={error} />
      <AlertBanner type="success" message={notice} />

      <SurfaceCard
        title="Order Management"
        action={
          <div className="no-scrollbar flex w-full overflow-x-auto rounded-xl border border-zinc-200 bg-zinc-50 p-1 sm:inline-flex sm:w-auto">
            {(
              [
                ["pos", `Purchase Orders (${pos.length})`],
                ["customers", `Customers (${customers.length})`],
                ["revisions", `Edit Requests (${allRevisions.length})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:py-1 ${
                  tab === k
                    ? "bg-white text-zinc-950 shadow-2xs"
                    : "text-zinc-500 hover:text-zinc-900"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        }
      >
        {tab === "pos" && (
          <>
            <div className="space-y-2.5 md:hidden">
              {pos.map((r) => {
                const pct = r.qty > 0 ? (r.approved / r.qty) * 100 : 0;
                const tone =
                  r.status === "Completed"
                    ? "emerald"
                    : r.status === "Partially Supplied"
                      ? "amber"
                      : r.status === "Cancelled"
                        ? "rose"
                        : "sky";
                return (
                  <div
                    key={r.id}
                    className="space-y-2 rounded-2xl border border-zinc-200/85 bg-zinc-50/50 p-3.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-zinc-950">
                          {r.poNumber}{" "}
                          <span className="rounded bg-zinc-200/70 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600">
                            Rev {r.revCount}
                          </span>
                        </div>
                        <div className="truncate text-zinc-600">
                          {r.customerName}
                        </div>
                      </div>
                      <StatusBadge tone={tone}>{r.status}</StatusBadge>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-500">
                      <span>
                        {r.size} • {r.quality}
                      </span>
                      <span>Due: {fmtDateGB(r.dueDate)}</span>
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between font-mono text-[11px]">
                        <span>
                          {r.approved.toFixed(2)} / {r.qty.toFixed(2)} MT
                        </span>
                        <span className="text-zinc-500">{Math.round(pct)}%</span>
                      </div>
                      <ProgressBar
                        pct={pct}
                        tone={r.status === "Completed" ? "emerald" : "teal"}
                      />
                    </div>
                    <div className="font-mono text-[11px] font-semibold text-zinc-800">
                      Balance: {r.balance.toFixed(3)} MT
                    </div>
                  </div>
                );
              })}
            </div>
            <div className={`hidden md:block ${ui.tableWrap}`}>
              <table className="w-full min-w-[960px] text-left">
              <thead className={ui.thead}>
                <tr>
                  <th className={ui.th}>PO Number &amp; Customer</th>
                  <th className={ui.th}>Spec</th>
                  <th className={ui.th}>Fulfillment</th>
                  <th className={ui.th}>Balance</th>
                  <th className={ui.th}>Dates</th>
                  <th className={ui.th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {pos.map((r) => {
                  const pct = r.qty > 0 ? (r.approved / r.qty) * 100 : 0;
                  const tone =
                    r.status === "Completed"
                      ? "emerald"
                      : r.status === "Partially Supplied"
                        ? "amber"
                        : r.status === "Cancelled"
                          ? "rose"
                          : "sky";
                  return (
                    <tr key={r.id} className={ui.tr}>
                      <td className={ui.td}>
                        <div className="font-mono text-xs font-bold text-zinc-950">
                          {r.poNumber}{" "}
                          <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500">
                            Rev {r.revCount}
                          </span>
                        </div>
                        <div className="text-xs text-zinc-500">
                          {r.customerName}
                        </div>
                      </td>
                      <td className={ui.td}>
                        <div className="text-xs font-medium text-zinc-900">
                          {r.size}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          {r.quality}
                        </div>
                      </td>
                      <td className={`${ui.td} min-w-[200px]`}>
                        <div className="mb-1 flex justify-between font-mono text-[11px]">
                          <span>
                            {r.approved.toFixed(2)} / {r.qty.toFixed(2)} MT
                          </span>
                          <span className="text-zinc-500">
                            {Math.round(pct)}%
                          </span>
                        </div>
                        <ProgressBar
                          pct={pct}
                          tone={r.status === "Completed" ? "emerald" : "teal"}
                        />
                      </td>
                      <td className={`${ui.td} font-mono font-semibold`}>
                        {r.balance.toFixed(3)} MT
                      </td>
                      <td className={ui.td}>
                        <div className="text-xs">PO: {fmtDateGB(r.poDate)}</div>
                        <div className="text-[11px] text-zinc-400">
                          Due: {fmtDateGB(r.dueDate)}
                        </div>
                      </td>
                      <td className={ui.td}>
                        <StatusBadge tone={tone}>{r.status}</StatusBadge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </>
        )}

        {tab === "customers" && (
          <div className={ui.tableWrap}>
            <table className="w-full text-left">
              <thead className={ui.thead}>
                <tr>
                  <th className={ui.th}>Code</th>
                  <th className={ui.th}>Customer</th>
                  <th className={ui.th}>Destination</th>
                  <th className={ui.th}>Contact</th>
                  <th className={ui.th}>Status</th>
                  <th className={ui.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c.id} className={ui.tr}>
                    <td className={`${ui.td} font-mono text-xs`}>{c.code}</td>
                    <td className={`${ui.td} font-semibold text-zinc-950`}>
                      {c.name}
                    </td>
                    <td className={ui.td}>{c.destination}</td>
                    <td className={ui.td}>{c.contact}</td>
                    <td className={ui.td}>
                      <StatusBadge tone={c.active ? "emerald" : "zinc"}>
                        {c.active ? "Active" : "Inactive"}
                      </StatusBadge>
                    </td>
                    <td className={ui.td}>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleCustomer(c.id)}
                          className="rounded-lg border border-zinc-200 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                        >
                          {c.active ? "Deactivate" : "Activate"}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCustomer(c.id)}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "revisions" && (
          <div className={ui.tableWrap}>
            <table className="w-full text-left">
              <thead className={ui.thead}>
                <tr>
                  <th className={ui.th}>Customer / PO</th>
                  <th className={ui.th}>Requested Change</th>
                  <th className={ui.th}>Reason</th>
                  <th className={ui.th}>Status</th>
                  <th className={ui.th}>Review</th>
                  <th className={ui.th}>Action</th>
                </tr>
              </thead>
              <tbody>
                {allRevisions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-zinc-400">
                      No PO edit requests yet.
                    </td>
                  </tr>
                ) : (
                  allRevisions.map((r) => (
                    <tr key={r.id} className={ui.tr}>
                      <td className={ui.td}>
                        <div className="font-semibold text-zinc-900">
                          {r.customerName}
                        </div>
                        <div className="font-mono text-[11px] text-zinc-500">
                          {r.poNumber} • Rev-{r.revisionNo}
                        </div>
                      </td>
                      <td className={ui.td}>
                        <div className="text-[11px] text-zinc-600">
                          {r.previousSize} → {r.newSize}
                        </div>
                        <div className="font-mono text-[11px] font-semibold text-zinc-900">
                          {r.previousQty.toFixed(3)} → {r.newQty.toFixed(3)} MT
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          Due: {r.previousDue || "-"} → {r.newDue || "-"}
                        </div>
                      </td>
                      <td className={ui.td}>
                        <div className="text-xs text-zinc-700">{r.reason}</div>
                        {r.requestedBy && (
                          <div className="mt-1 text-[10px] text-zinc-400">
                            Requested by {r.requestedBy}
                          </div>
                        )}
                      </td>
                      <td className={ui.td}>
                        <StatusBadge
                          tone={
                            r.status === "Approved"
                              ? "emerald"
                              : r.status === "Rejected"
                                ? "rose"
                                : "amber"
                          }
                        >
                          {r.status || "Pending"}
                        </StatusBadge>
                      </td>
                      <td className={ui.td}>
                        {r.status === "Approved" || r.status === "Rejected" ? (
                          <div className="text-[11px] text-zinc-600">
                            {r.reviewedBy || "Admin"}
                            {r.reviewedAt ? ` • ${fmtDateGB(r.reviewedAt)}` : ""}
                            {r.reviewReason && (
                              <div className="mt-1 text-[10px] text-zinc-400">
                                {r.reviewReason}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-zinc-400">Waiting for Admin</span>
                        )}
                      </td>
                      <td className={ui.td}>
                        {userRole === "admin" && r.status === "Pending" ? (
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => void reviewPOEdit(r.id, "approvePOEdit")}
                              className={ui.btnTeal}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => void reviewPOEdit(r.id, "rejectPOEdit")}
                              className={ui.btnDanger}
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-zinc-400">-</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>

      {/* Customer Drawer */}
      <SlideDrawer
        open={drawer === "customer"}
        onClose={() => setDrawer(null)}
        title="Add Customer Account"
      >
        <form onSubmit={handleAddCustomer} className="space-y-4">
          <AlertBanner type="error" message={error} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={ui.label}>Customer Code</label>
              <input
                type="text"
                value={custCode}
                onChange={(e) => setCustCode(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Customer Name *</label>
              <input
                type="text"
                required
                value={custName}
                onChange={(e) => setCustName(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Default Destination</label>
              <input
                type="text"
                value={custDest}
                onChange={(e) => setCustDest(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Contact Person</label>
              <input
                type="text"
                value={custContact}
                onChange={(e) => setCustContact(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Phone</label>
              <input
                type="text"
                value={custPhone}
                onChange={(e) => setCustPhone(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>GST / Tax No.</label>
              <input
                type="text"
                value={custGst}
                onChange={(e) => setCustGst(e.target.value)}
                className={ui.input}
              />
            </div>
          </div>
          <button type="submit" className={ui.btnTeal}>
            Save Customer
          </button>
        </form>
      </SlideDrawer>

      {/* Create PO Drawer */}
      <SlideDrawer
        open={drawer === "po"}
        onClose={() => setDrawer(null)}
        title="Create Customer PO"
      >
        <form onSubmit={handleSavePO} className="space-y-4">
          <AlertBanner type="error" message={error} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={ui.label}>Customer *</label>
              <select
                value={poCustomerId}
                onChange={(e) => setPoCustomerId(e.target.value)}
                className={ui.select}
              >
                <option value="">Select customer</option>
                {customers
                  .filter((c) => c.active)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>PO Number *</label>
              <input
                type="text"
                required
                value={poNumber}
                onChange={(e) => setPoNumber(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>PO Date</label>
              <input
                type="date"
                value={poDate}
                onChange={(e) => setPoDate(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>PO Received Date</label>
              <input
                type="date"
                value={poReceivedDate}
                onChange={(e) => setPoReceivedDate(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>PO Approved Date</label>
              <input
                type="date"
                value={poApprovedDate}
                onChange={(e) => setPoApprovedDate(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Due Date</label>
              <input
                type="date"
                value={poDue}
                onChange={(e) => setPoDue(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Material Size</label>
              <select
                value={poSize}
                onChange={(e) => setPoSize(e.target.value)}
                className={ui.select}
              >
                {master.sizes.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Required Quality</label>
              <select
                value={poQuality}
                onChange={(e) => setPoQuality(e.target.value)}
                className={ui.select}
              >
                {master.qualities.map((q) => (
                  <option key={q}>{q}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>Quantity (MT) *</label>
              <input
                type="number"
                step="0.001"
                required
                value={poQty}
                onChange={(e) => setPoQty(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Destination</label>
              <input
                type="text"
                value={poDest}
                onChange={(e) => setPoDest(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Marketing Rep</label>
              <input
                type="text"
                value={poMarketing}
                onChange={(e) => setPoMarketing(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>Remarks</label>
              <input
                type="text"
                value={poRemarks}
                onChange={(e) => setPoRemarks(e.target.value)}
                className={ui.input}
              />
            </div>
          </div>
          <button type="submit" className={ui.btnTeal}>
            Create Purchase Order
          </button>
        </form>
      </SlideDrawer>

      {/* Edit PO Drawer */}
      <SlideDrawer
        open={drawer === "revise"}
        onClose={() => setDrawer(null)}
        title="Edit Existing Purchase Order"
      >
        <form onSubmit={handleRevisePO} className="space-y-4">
          <AlertBanner type="error" message={error} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={ui.label}>Select PO to Edit</label>
              <select
                value={revPoId}
                onChange={(e) => {
                  setRevPoId(e.target.value);
                  const found = pos.find((p) => p.id === e.target.value);
                  if (found) {
                    setRevSize(found.size);
                    setRevQty(String(found.qty));
                    setRevDue(found.dueDate);
                  }
                }}
                className={ui.select}
              >
                <option value="">Choose PO</option>
                {pos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.customerName} • {p.poNumber} ({p.qty.toFixed(3)} MT)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>New Size</label>
              <select
                value={revSize}
                onChange={(e) => setRevSize(e.target.value)}
                className={ui.select}
              >
                {master.sizes.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ui.label}>New Quantity (MT)</label>
              <input
                type="number"
                step="0.001"
                value={revQty}
                onChange={(e) => setRevQty(e.target.value)}
                className={ui.input}
              />
            </div>
            <div>
              <label className={ui.label}>New Due Date</label>
              <input
                type="date"
                value={revDue}
                onChange={(e) => setRevDue(e.target.value)}
                className={ui.input}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={ui.label}>Reason for Edit *</label>
              <input
                type="text"
                value={revReason}
                onChange={(e) => setRevReason(e.target.value)}
                className={ui.input}
              />
            </div>
          </div>
          {selectedRevPo && (
            <div className="grid gap-2 rounded-xl bg-zinc-50 p-3 text-xs text-zinc-600 sm:grid-cols-3">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                  Approved Supply
                </div>
                <strong className="text-zinc-900">
                  {selectedRevPo.approved.toFixed(3)} MT
                </strong>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                  Current Balance
                </div>
                <strong className="text-zinc-900">
                  {selectedRevPo.balance.toFixed(3)} MT
                </strong>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                  After Edit Balance
                </div>
                <strong className="text-teal-800">
                  {proposedBalance !== null
                    ? `${proposedBalance.toFixed(3)} MT`
                    : "Enter new quantity"}
                </strong>
              </div>
            </div>
          )}
          <button type="submit" className={ui.btnTeal}>
            Submit Edit for Admin Approval
          </button>
        </form>
      </SlideDrawer>
    </div>
  );
}
