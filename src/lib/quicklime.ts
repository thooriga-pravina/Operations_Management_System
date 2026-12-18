export interface ShelfRules {
  shelfLife: number;
  w1: number;
  w2: number;
  dead: number;
}

export const DEFAULT_MASTER_LISTS = {
  kilns: ["Kiln 1", "Kiln 2"],
  screens: ["Kiln 1 Screen", "Kiln 2 Screen"],
  sizes: [
    "K1 Size 1",
    "K1 Size 2",
    "K1 Size 3",
    "K1 Size 4",
    "K2 Size 1",
    "K2 Size 2",
    "K2 Size 3",
    "K2 Size 4",
  ],
  silos: [
    "Silo 1",
    "Silo 2",
    "Silo 3",
    "Silo 4",
    "Silo 5",
    "Silo 6",
    "Silo 7",
    "Silo 8",
  ],
  shifts: ["A", "B", "C"],
  qualities: ["High Purity", "Low Purity"],
  locations: ["Quicklime Storage Area", "Warehouse Storage Area"],
  shelfLife: 45,
  w1: 15,
  w2: 10,
  dead: 5,
};

export const DISPATCH_MISS_REASONS = [
  "Stock Not Available",
  "Customer Hold",
  "Vehicle Not Available",
  "Quality Issue",
  "Production Shortage",
  "PO / Commercial Hold",
  "Customer Rescheduled",
  "Other",
] as const;

export const RETURN_DISPOSITIONS = [
  "Unload to Plant Storage",
  "Divert to Another Customer",
  "Hold for Management Decision",
  "Scrap / Dispose",
] as const;

export const TRANSFER_REASONS = [
  "Space shortage",
  "FIFO arrangement",
  "Customer reservation",
  "Repacking",
  "Operational requirement",
  "Other",
] as const;

export function parseJsonStringArray(raw: string, fallback: string[]): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return fallback;
    const clean = parsed
      .filter((x): x is string => typeof x === "string")
      .map((x) => x.trim())
      .filter(Boolean);
    return clean.length > 0 ? clean : fallback;
  } catch {
    return fallback;
  }
}

export function fmtDateGB(dateStr: string | null | undefined): string {
  if (!dateStr) return "-";
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-GB");
}

export function yymmdd(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return "000000";
  return (
    String(d.getFullYear()).slice(2) +
    String(d.getMonth() + 1).padStart(2, "0") +
    String(d.getDate()).padStart(2, "0")
  );
}

export function monthEndDate(monthStr: string): string {
  const [y, m] = monthStr.split("-").map(Number);
  if (!y || !m) return new Date().toISOString().slice(0, 10);
  const d = new Date(Date.UTC(y, m, 0));
  return d.toISOString().slice(0, 10);
}

export function normalizeBarcode(raw: unknown): string {
  let x = String(raw ?? "").trim().toUpperCase();
  x = x.replace(/^QL(CUSTOMER|BAG):/, "");
  if (/^\d{1,5}$/.test(x)) return x.padStart(5, "0");
  if (/^[A-Z]\d{1,4}$/.test(x)) return x[0] + x.slice(1).padStart(4, "0");
  return "";
}

export function barcodeOrdinal(code: string): number {
  const x = normalizeBarcode(code);
  if (!x) return 0;
  if (/^\d{5}$/.test(x)) return Number(x);
  return 99999 + (x.charCodeAt(0) - 65) * 9999 + Number(x.slice(1));
}

export function barcodeFromOrdinal(n: number): string {
  const num = Number(n);
  if (num >= 1 && num <= 99999) return String(num).padStart(5, "0");
  const k = num - 99999;
  if (k < 1 || k > 26 * 9999) return "";
  const letter = String.fromCharCode(65 + Math.floor((k - 1) / 9999));
  const rem = ((k - 1) % 9999) + 1;
  return letter + String(rem).padStart(4, "0");
}

export function packingSequenceCode(seq = 1): string {
  const cycle = 26 * 999;
  let n = Math.floor(Number(seq) || 1);
  n = (((n - 1) % cycle) + cycle) % cycle;
  const letter = String.fromCharCode(65 + Math.floor(n / 999));
  const number = (n % 999) + 1;
  return `${letter}${String(number).padStart(3, "0")}`;
}

export function makePackingBatchNo(
  f: { packedDate: string; kiln: string; shift: string },
  seq = 1
): string {
  const k = String(f.kiln || "K").replace(/[^0-9]/g, "") || "1";
  const sh = String(f.shift || "S")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
  return `PB-${yymmdd(f.packedDate)}-K${String(k).padStart(2, "0")}-${sh}-${packingSequenceCode(seq)}`;
}

export function makePackingLot(
  f: {
    kiln: string;
    size: string;
    silo: string;
    packedDate: string;
    shift: string;
  },
  seq = 1
): string {
  const k = f.kiln === "Kiln 1" ? "K1" : f.kiln === "Kiln 2" ? "K2" : "K0";
  return `${k}-PENDING-${f.size.replace(/\s+/g, "")}-${f.silo.replace(/\s+/g, "")}-${yymmdd(f.packedDate)}-${f.shift}-${packingSequenceCode(seq)}`;
}

export function makeFinalLot(f: {
  kiln: string;
  quality: string;
  size: string;
  silo: string;
  packedDate: string;
  shift: string;
}): string {
  const k = f.kiln === "Kiln 1" ? "K1" : f.kiln === "Kiln 2" ? "K2" : "K0";
  const q = f.quality === "High Purity" ? "HP" : "LP";
  return `${k}-${q}-${f.size.replace(/\s+/g, "")}-${f.silo.replace(/\s+/g, "")}-${yymmdd(f.packedDate)}-${f.shift}`;
}

export function makeOpeningStockLot(
  f: { kiln: string; quality: string; size: string; packedDate: string },
  seq = 1
): string {
  const k = f.kiln === "Kiln 1" ? "K1" : f.kiln === "Kiln 2" ? "K2" : "K0";
  const q =
    f.quality === "High Purity"
      ? "HP"
      : f.quality === "Low Purity"
        ? "LP"
        : "PENDING";
  const sz = String(f.size || "SIZE")
    .replace(/\s+/g, "")
    .replace(/[^A-Za-z0-9-]/g, "");
  return `OS-${k}-${q}-${sz}-${yymmdd(f.packedDate)}-B${String(seq || 1).padStart(3, "0")}`;
}

export function makeOpeningGroupNo(asOf: string, seq: number): string {
  return `OS-${String(asOf || "2026-10-01").replace(/-/g, "").slice(2)}-${String(seq).padStart(3, "0")}`;
}

export function validBagWeight(w: unknown): boolean {
  const s = String(w ?? "").trim();
  const n = Number(s);
  return s !== "" && Number.isFinite(n) && n >= 0.6 && n <= 1.4;
}

export function distributeOpeningWeights(
  totalQty: number,
  count: number
): string[] | null {
  const milli = Math.round(Number(totalQty || 0) * 1000);
  if (!(milli > 0) || !Number.isInteger(count) || count < 1) return null;
  const base = Math.floor(milli / count);
  const rem = milli - base * count;
  const arr = Array.from(
    { length: count },
    (_, i) => (base + (i < rem ? 1 : 0)) / 1000
  );
  if (arr.some((x) => x < 0.6 || x > 1.4)) return null;
  return arr.map((x) => x.toFixed(3));
}

export interface ShelfInfo {
  text:
    | "DISPATCHED"
    | "EXPIRED"
    | "DEAD WARNING"
    | "2ND WARNING"
    | "1ST WARNING"
    | "SAFE";
  cls: "dispatched" | "expired" | "dead" | "second" | "first" | "safe";
  days: number | null;
  endDate: string;
}

export function addDaysToYmd(ymd: string, days: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test((ymd || "").trim())) return "";
  const dt = new Date(`${ymd.trim()}T00:00:00.000Z`);
  if (Number.isNaN(dt.getTime())) return "";
  dt.setUTCDate(dt.getUTCDate() + Math.round(Number(days || 0)));
  return dt.toISOString().slice(0, 10);
}

export function shelfStatusAsOf(
  packedDate: string,
  refDateStr: string,
  rules: ShelfRules,
  isDispatched = false,
  explicitExpiryDate = ""
): ShelfInfo {
  const cleanedExpiry = (explicitExpiryDate || "").trim();
  const hasExplicit = /^\d{4}-\d{2}-\d{2}$/.test(cleanedExpiry);
  const end = hasExplicit
    ? new Date(`${cleanedExpiry}T00:00:00.000Z`)
    : new Date(`${packedDate}T00:00:00.000Z`);
  if (!hasExplicit) {
    end.setUTCDate(end.getUTCDate() + Number(rules.shelfLife || 45));
  }
  const ref = new Date(`${refDateStr}T00:00:00.000Z`);
  const days = Math.round((end.getTime() - ref.getTime()) / 86400000);
  const endDate = Number.isNaN(end.getTime())
    ? ""
    : end.toISOString().slice(0, 10);

  if (isDispatched) {
    return { text: "DISPATCHED", cls: "dispatched", days: null, endDate };
  }
  if (days < 0) return { text: "EXPIRED", cls: "expired", days, endDate };
  if (days <= rules.dead)
    return { text: "DEAD WARNING", cls: "dead", days, endDate };
  if (days <= rules.w2)
    return { text: "2ND WARNING", cls: "second", days, endDate };
  if (days <= rules.w1)
    return { text: "1ST WARNING", cls: "first", days, endDate };
  return { text: "SAFE", cls: "safe", days, endDate };
}

export const PUBLIC_FIELD_OPTIONS = [
  { key: "quality", label: "Quality Grade & Pass Badge" },
  { key: "purity", label: "Tested CaO Purity %" },
  { key: "mfgDate", label: "Manufacturing / Certified Date" },
  { key: "weight", label: "Net Bag Weight (MT)" },
  { key: "size", label: "Material Size" },
  { key: "silo", label: "Packed Silo" },
  { key: "lot", label: "Packing Lot Reference" },
  { key: "barcode", label: "Bag Barcode Number" },
] as const;

export type PublicFieldKey = (typeof PUBLIC_FIELD_OPTIONS)[number]["key"];

export const DEFAULT_PUBLIC_FIELDS: PublicFieldKey[] =
  PUBLIC_FIELD_OPTIONS.map((f) => f.key);

export const DEFAULT_PUBLIC_BRAND_TITLE = "EASTERNBULK • QUICKLIME";
export const DEFAULT_PUBLIC_FOOTER_NOTE =
  "EasternBulk Lime Products Private Limited";

const VALID_PUBLIC_FIELD_SET = new Set<string>(DEFAULT_PUBLIC_FIELDS);

export function sanitizePublicFields(raw: unknown): PublicFieldKey[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<PublicFieldKey>();
  for (const item of raw) {
    if (typeof item === "string" && VALID_PUBLIC_FIELD_SET.has(item)) {
      seen.add(item as PublicFieldKey);
    }
  }
  return Array.from(seen);
}

export function parsePublicFieldsJson(
  raw: string | null | undefined
): PublicFieldKey[] | null {
  if (!raw || !raw.trim()) return null;
  try {
    return sanitizePublicFields(JSON.parse(raw));
  } catch {
    return null;
  }
}

export const QC_REJECTED_LABEL = "QC Rejected";

export function isBagQcRejected(bag: {
  qualityApproved: boolean;
  quality?: string | null;
}): boolean {
  return !bag.qualityApproved && bag.quality === QC_REJECTED_LABEL;
}

export function getBagQcDisplay(bag: {
  qualityApproved: boolean;
  quality?: string | null;
  reQcRequired?: boolean;
}): {
  label: string;
  tone: "emerald" | "teal" | "amber" | "rose";
} {
  if (bag.qualityApproved) {
    return { label: bag.quality || "Approved", tone: "emerald" };
  }
  if (bag.reQcRequired) {
    return { label: "Re-QC Pending", tone: "rose" };
  }
  if (bag.quality === QC_REJECTED_LABEL) {
    return { label: QC_REJECTED_LABEL, tone: "rose" };
  }
  return { label: "Pending QC", tone: "amber" };
}

export function isRejectedQc(status: string | null | undefined): boolean {
  return /reject|return/i.test(String(status || ""));
}

export function isApprovedQc(status: string | null | undefined): boolean {
  return /^approved$/i.test(String(status || "").trim());
}
