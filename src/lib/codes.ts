import crypto from "node:crypto";
import QRCode from "qrcode";
import bwipjs from "bwip-js/node";
import { normalizeBarcode } from "@/lib/quicklime";

/**
 * Generates an unguessable 16-character URL-safe QR token.
 */
export function generateQrToken(): string {
  return crypto.randomBytes(12).toString("base64url");
}

/**
 * Constructs the full public QR scan URL using APP_PUBLIC_URL or the active request origin.
 */
export function buildPublicQrUrl(origin: string, qrToken: string): string {
  const base = (process.env.APP_PUBLIC_URL || origin).replace(/\/+$/, "");
  return `${base}/q/${qrToken}`;
}

export type ParsedScan =
  | { kind: "qr"; value: string }
  | { kind: "barcode"; value: string };

/**
 * Parses either a /q/<token> QR URL, a legacy QLCUSTOMER:/QLBAG: payload, or a bag barcode ID.
 */
export function parseScannedCode(rawInput: string): ParsedScan | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const pathMatch = trimmed.match(/\/q\/([A-Za-z0-9_-]{6,64})(?:[/?#]|$)/);
  if (pathMatch?.[1]) {
    return { kind: "qr", value: pathMatch[1] };
  }

  const normalized = normalizeBarcode(trimmed);
  if (normalized) {
    return { kind: "barcode", value: normalized };
  }

  return { kind: "barcode", value: trimmed.toUpperCase() };
}

/**
 * Generates a high-contrast QR code PNG buffer with clean quiet-zone margin.
 */
export async function generateQrPngBuffer(url: string): Promise<Buffer> {
  return QRCode.toBuffer(url, {
    type: "png",
    width: 480,
    margin: 3,
    errorCorrectionLevel: "M",
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });
}

/**
 * Generates a crisp scalable QR code SVG string.
 */
export async function generateQrSvg(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: "svg",
    margin: 3,
    errorCorrectionLevel: "M",
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });
}

/**
 * Generates a Code 128 1D barcode PNG buffer with human-readable digits underneath.
 */
export async function generateBarcodePngBuffer(value: string): Promise<Buffer> {
  return bwipjs.toBuffer({
    bcid: "code128",
    text: value,
    scale: 3,
    height: 14,
    includetext: true,
    textxalign: "center",
    textsize: 11,
    backgroundcolor: "ffffff",
    paddingwidth: 8,
    paddingheight: 6,
  });
}

/**
 * Generates a crisp scalable Code 128 1D barcode SVG string.
 */
export function generateBarcodeSvg(value: string): string {
  return bwipjs.toSVG({
    bcid: "code128",
    text: value,
    scale: 3,
    height: 14,
    includetext: true,
    textxalign: "center",
    textsize: 11,
    backgroundcolor: "ffffff",
    paddingwidth: 8,
    paddingheight: 6,
  });
}
