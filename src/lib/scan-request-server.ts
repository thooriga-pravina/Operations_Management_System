import { hashClientIp } from "@/lib/session-token";

function decodeHeaderValue(raw: string | null, maxLen: number): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    return decodeURIComponent(trimmed).slice(0, maxLen);
  } catch {
    return trimmed.slice(0, maxLen);
  }
}

export interface ScanRequestMeta {
  ipHash: string;
  userAgent: string;
  geoCity: string;
  geoRegion: string;
  geoCountry: string;
}

/**
 * Extracts anonymized IP hash, user-agent, and Vercel IP geo headers from an incoming request.
 */
export function extractScanRequestMeta(headerReader: {
  get(name: string): string | null;
}): ScanRequestMeta {
  const rawIp =
    headerReader.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    headerReader.get("x-real-ip") ??
    null;

  return {
    ipHash: hashClientIp(rawIp),
    userAgent: (headerReader.get("user-agent") ?? "").slice(0, 180),
    geoCity: decodeHeaderValue(headerReader.get("x-vercel-ip-city"), 80),
    geoRegion: decodeHeaderValue(
      headerReader.get("x-vercel-ip-country-region"),
      40
    ),
    geoCountry: decodeHeaderValue(
      headerReader.get("x-vercel-ip-country"),
      16
    ).toUpperCase(),
  };
}
