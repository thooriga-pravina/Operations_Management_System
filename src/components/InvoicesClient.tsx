"use client";

import { useMemo, useState } from "react";
import { FileSpreadsheet, FileText, Search } from "lucide-react";
import { fmtDateGB } from "@/lib/quicklime";
import { PageHeader, StatusBadge, SurfaceCard, ui } from "@/components/ui";

interface InvoiceRow {
  id: string;
  dispatchDate: string;
  invoice: string;
  poId: string;
  poNumber: string;
  vehicle: string;
  transporterName: string;
  customer: string;
  destination: string;
  size: string;
  sizeMix: string;
  quality: string;
  bagsCount: number;
  qty: number;
  status: string;
  dispatchQcDate: string;
  dispatchQcBy: string;
  dispatchQcRemarks: string;
  certificate: { id: string; fileName: string } | null;
  poDetails: {
    poNumber: string;
    customerName: string;
    qty: number;
    originalQty: number;
    approved: number;
    balance: number;
    status: string;
    poDate: string;
    dueDate: string;
    size: string;
    quality: string;
  } | null;
  bagRows: Array<{
    barcodeNo: string;
    batchNo: string;
    packedDate: string;
    size: string;
    qty: number;
    originalLot: string;
    finalLot: string;
    quality: string;
    qcPurity: number | null;
    qcBy: string;
    qcDate: string;
    qcHistoryText: string;
    location: string;
  }>;
}

export function InvoicesClient({
  initialInvoices,
  purchaseOrders,
  customers,
}: {
  initialInvoices: InvoiceRow[];
  purchaseOrders: Array<{
    id: string;
    poNumber: string;
    customerName: string;
    poDate: string;
    qty: number;
    approved: number;
    balance: number;
  }>;
  customers: Array<{ id: string; name: string }>;
}) {
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(initialInvoices[0]?.id ?? "");
  const [summaryPoId, setSummaryPoId] = useState("");
  const [summaryCustomerId, setSummaryCustomerId] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return initialInvoices;
    return initialInvoices.filter(
      (i) =>
        i.invoice.toLowerCase().includes(q) ||
        i.poNumber.toLowerCase().includes(q) ||
        i.customer.toLowerCase().includes(q)
    );
  }, [initialInvoices, search]);

  const poFiltered = useMemo(() => {
    if (!summaryPoId) return [];
    return initialInvoices.filter((i) => i.poId === summaryPoId);
  }, [initialInvoices, summaryPoId]);

  const customerFiltered = useMemo(() => {
    if (!summaryCustomerId) return [];
    const cust = customers.find((c) => c.id === summaryCustomerId);
    if (!cust) return [];
    return initialInvoices.filter((i) => i.customer === cust.name);
  }, [initialInvoices, customers, summaryCustomerId]);

  const selected =
    initialInvoices.find((i) => i.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Commercial"
        title="Invoice Traceability Ledger"
        description="Filter shipments by Invoice, PO Number, or Customer to trace every delivered bag back to its manufacturing lot and lab CaO test."
        actions={
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <div className="relative flex-1 sm:w-72 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Invoice, PO, Customer..."
                className="min-h-[40px] w-full rounded-xl border border-zinc-200 bg-white py-1.5 pl-8 pr-3 text-base outline-none focus:border-teal-600 sm:min-h-0 sm:text-xs"
              />
            </div>
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className={ui.btnSecondary}
              >
                Clear
              </button>
            )}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <SurfaceCard title="PO-Wise Invoice Rollup">
          <select
            value={summaryPoId}
            onChange={(e) => setSummaryPoId(e.target.value)}
            className={ui.select}
          >
            <option value="">Select Customer PO</option>
            {purchaseOrders.map((p) => (
              <option key={p.id} value={p.id}>
                {p.customerName} • {p.poNumber} • {fmtDateGB(p.poDate)}
              </option>
            ))}
          </select>
          {summaryPoId && (
            <div className="mt-3 space-y-2 text-xs">
              <div className="font-medium text-zinc-500">
                Invoices: {poFiltered.length} • Total:{" "}
                <strong className="font-mono text-zinc-900">
                  {poFiltered.reduce((s, i) => s + i.qty, 0).toFixed(3)} MT
                </strong>
              </div>
              {poFiltered.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => setSelectedId(inv.id)}
                  className="flex w-full justify-between rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-left transition hover:border-teal-400"
                >
                  <span className="font-mono font-medium text-zinc-900">
                    {inv.invoice} ({fmtDateGB(inv.dispatchDate)})
                  </span>
                  <span className="font-mono font-bold text-teal-800">
                    {inv.qty.toFixed(3)} MT
                  </span>
                </button>
              ))}
            </div>
          )}
        </SurfaceCard>

        <SurfaceCard title="Customer-Wise Invoice Rollup">
          <select
            value={summaryCustomerId}
            onChange={(e) => setSummaryCustomerId(e.target.value)}
            className={ui.select}
          >
            <option value="">Select Customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {summaryCustomerId && (
            <div className="mt-3 space-y-2 text-xs">
              <div className="font-medium text-zinc-500">
                Invoices: {customerFiltered.length} • Total:{" "}
                <strong className="font-mono text-zinc-900">
                  {customerFiltered.reduce((s, i) => s + i.qty, 0).toFixed(3)} MT
                </strong>
              </div>
              {customerFiltered.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => setSelectedId(inv.id)}
                  className="flex w-full justify-between rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-left transition hover:border-teal-400"
                >
                  <span className="font-mono font-medium text-zinc-900">
                    {inv.invoice} • PO {inv.poNumber}
                  </span>
                  <span className="font-mono font-bold text-teal-800">
                    {inv.qty.toFixed(3)} MT
                  </span>
                </button>
              ))}
            </div>
          )}
        </SurfaceCard>
      </div>

      <SurfaceCard title="Dispatched Invoices" subtitle="Select any invoice row to drill down into bag-level genealogy">
        <div className="space-y-2.5 md:hidden">
          {filtered.map((r) => (
            <div
              key={r.id}
              className={`space-y-2 rounded-2xl border p-3.5 text-xs ${
                r.id === selected?.id
                  ? "border-teal-300 bg-teal-50/40"
                  : "border-zinc-200/85 bg-zinc-50/50"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 font-mono font-bold text-zinc-950">
                    <FileSpreadsheet className="h-3.5 w-3.5 text-teal-700" />
                    {r.invoice || "-"}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {r.customer} • PO {r.poNumber}
                  </div>
                </div>
                <StatusBadge
                  tone={
                    r.status === "Approved"
                      ? "emerald"
                      : r.status === "Rejected"
                        ? "rose"
                        : "amber"
                  }
                >
                  {r.status}
                </StatusBadge>
              </div>
              <div className="text-zinc-600">
                {r.vehicle} • {fmtDateGB(r.dispatchDate)} • {r.sizeMix} (
                {r.bagsCount} bags)
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-zinc-200/70 pt-2">
                <span className="font-mono font-bold text-zinc-900">
                  {r.qty.toFixed(3)} MT
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedId(r.id)}
                  className={r.id === selected?.id ? ui.btnTeal : ui.btnSecondary}
                >
                  {r.id === selected?.id ? "Inspecting" : "Inspect Bags"}
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className={`hidden md:block ${ui.tableWrap}`}>
          <table className="w-full min-w-[900px] text-left">
            <thead className={ui.thead}>
              <tr>
                <th className={ui.th}>Invoice</th>
                <th className={ui.th}>Date &amp; Truck</th>
                <th className={ui.th}>Customer &amp; PO</th>
                <th className={ui.th}>Spec &amp; Bags</th>
                <th className={ui.th}>Qty MT</th>
                <th className={ui.th}>Status</th>
                <th className={ui.th}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr
                  key={r.id}
                  className={`${ui.tr} ${
                    r.id === selected?.id ? "bg-teal-50/50" : ""
                  }`}
                >
                  <td className={`${ui.td} font-mono font-bold text-zinc-950`}>
                    <div className="flex items-center gap-1.5">
                      <FileSpreadsheet className="h-3.5 w-3.5 text-teal-700" />
                      {r.invoice || "-"}
                    </div>
                  </td>
                  <td className={ui.td}>
                    <div>{r.vehicle}</div>
                    <div className="text-[11px] text-zinc-400">
                      {fmtDateGB(r.dispatchDate)}
                    </div>
                  </td>
                  <td className={ui.td}>
                    <div className="font-medium text-zinc-900">{r.customer}</div>
                    <div className="font-mono text-xs text-zinc-500">
                      {r.poNumber}
                    </div>
                  </td>
                  <td className={ui.td}>
                    {r.sizeMix} • {r.bagsCount} bags
                  </td>
                  <td className={`${ui.td} font-mono font-semibold`}>
                    {r.qty.toFixed(3)}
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
                      {r.status}
                    </StatusBadge>
                  </td>
                  <td className={ui.td}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(r.id)}
                      className={
                        r.id === selected?.id ? ui.btnTeal : ui.btnSecondary
                      }
                    >
                      {r.id === selected?.id ? "Inspecting" : "Inspect Bags"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SurfaceCard>

      {selected && (
        <SurfaceCard
          title={`Invoice ${selected.invoice} — Bag Traceability (${selected.bagRows.length} bags)`}
          subtitle={`${fmtDateGB(selected.dispatchDate)} • ${selected.customer} • Truck ${selected.vehicle} • QC by ${selected.dispatchQcBy || "-"}`}
          action={
            selected.certificate && (
              <a
                href={`/api/attachments/${selected.certificate.id}`}
                className={ui.btnSecondary}
              >
                <FileText className="h-3.5 w-3.5 text-teal-700" />
                {selected.certificate.fileName}
              </a>
            )
          }
        >
          <div className="space-y-2 md:hidden">
            {selected.bagRows.map((b) => (
              <div
                key={b.barcodeNo}
                className="space-y-1.5 rounded-2xl border border-zinc-200/85 bg-zinc-50/50 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-zinc-950">
                    {b.barcodeNo}
                  </span>
                  <StatusBadge tone="emerald">
                    {b.quality}
                    {b.qcPurity != null ? ` • ${b.qcPurity}%` : ""}
                  </StatusBadge>
                </div>
                <div className="text-zinc-700">
                  {b.size} • {b.qty.toFixed(3)} MT • {b.batchNo} (
                  {fmtDateGB(b.packedDate)})
                </div>
                <div className="font-mono text-[11px] text-zinc-500">
                  Lot: {b.finalLot}
                </div>
              </div>
            ))}
          </div>
          <div className={`hidden md:block ${ui.tableWrap}`}>
            <table className="w-full min-w-[1000px] text-left">
              <thead className={ui.thead}>
                <tr>
                  <th className={ui.th}>Barcode</th>
                  <th className={ui.th}>Batch / Packed</th>
                  <th className={ui.th}>Size &amp; Weight</th>
                  <th className={ui.th}>Original Lot</th>
                  <th className={ui.th}>Final Lot</th>
                  <th className={ui.th}>Quality &amp; CaO %</th>
                  <th className={ui.th}>QC By / Prior History</th>
                </tr>
              </thead>
              <tbody>
                {selected.bagRows.map((b) => (
                  <tr key={b.barcodeNo} className={ui.tr}>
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
                      {b.size} •{" "}
                      <span className="font-mono">{b.qty.toFixed(3)} MT</span>
                    </td>
                    <td className={`${ui.td} font-mono text-xs`}>
                      {b.originalLot}
                    </td>
                    <td className={`${ui.td} font-mono text-xs`}>
                      {b.finalLot}
                    </td>
                    <td className={ui.td}>
                      <StatusBadge tone="emerald">{b.quality}</StatusBadge>{" "}
                      <span className="ml-1 font-mono text-xs text-zinc-600">
                        {b.qcPurity != null ? `${b.qcPurity}%` : ""}
                      </span>
                    </td>
                    <td className={ui.td}>
                      <div className="text-xs">{b.qcBy}</div>
                      <div className="text-[11px] text-zinc-400">
                        {b.qcHistoryText}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SurfaceCard>
      )}
    </div>
  );
}
