export const PLANT_TZ_OFFSET_MINUTES = 330; // Asia/Kolkata (+05:30)

export interface ReadableDeviceInfo {
  label: string;
  category: "mobile" | "tablet" | "desktop" | "bot" | "unknown";
}

export function isValidYmd(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function normalizeTzOffsetMinutes(raw?: number | string | null): number {
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(num)) return PLANT_TZ_OFFSET_MINUTES;
  const clamped = Math.round(num);
  if (clamped < -720 || clamped > 840) return PLANT_TZ_OFFSET_MINUTES;
  return clamped;
}

/**
 * Returns YYYY-MM-DD in the specified timezone offset (defaults to plant IST +05:30).
 */
export function getPlantYmd(
  offsetMinutes = PLANT_TZ_OFFSET_MINUTES,
  daysAgo = 0
): string {
  const ms =
    Date.now() + offsetMinutes * 60_000 - daysAgo * 24 * 60 * 60_000;
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Converts a YYYY-MM-DD calendar date in `offsetMinutes` to [startUtc, endExclusiveUtc).
 */
export function parseLocalDateRangeUtc(
  ymd: string,
  offsetMinutes = PLANT_TZ_OFFSET_MINUTES,
  spanDays = 1
): { gte: Date; lt: Date } | null {
  if (!isValidYmd(ymd)) return null;
  const midnightUtcMs = Date.parse(`${ymd}T00:00:00.000Z`);
  if (Number.isNaN(midnightUtcMs)) return null;
  const startMs = midnightUtcMs - offsetMinutes * 60_000;
  const endMs = startMs + spanDays * 24 * 60 * 60_000;
  return {
    gte: new Date(startMs),
    lt: new Date(endMs),
  };
}

/**
 * Orders a pair of YYYY-MM-DD dates (accepts reversed or single date) into a normalized inclusive range.
 */
export function normalizeYmdPair(
  rawFrom?: string | null,
  rawTo?: string | null,
  rawSingle?: string | null
): { from: string; to: string } | null {
  const validFrom = isValidYmd(rawFrom) ? rawFrom : "";
  const validTo = isValidYmd(rawTo) ? rawTo : "";
  const validSingle = isValidYmd(rawSingle) ? rawSingle : "";

  if (validFrom && validTo) {
    return validFrom <= validTo
      ? { from: validFrom, to: validTo }
      : { from: validTo, to: validFrom };
  }
  const single = validFrom || validTo || validSingle;
  return single ? { from: single, to: single } : null;
}

/**
 * Converts an inclusive [fromYmd, toYmd] local range in `offsetMinutes` into [startUtc, endExclusiveUtc).
 */
export function parseLocalDateRangeBetweenUtc(
  fromYmd: string,
  toYmd: string,
  offsetMinutes = PLANT_TZ_OFFSET_MINUTES
): { gte: Date; lt: Date; from: string; to: string; days: number } | null {
  const pair = normalizeYmdPair(fromYmd, toYmd);
  if (!pair) return null;
  const startMidnight = Date.parse(`${pair.from}T00:00:00.000Z`);
  const endMidnight = Date.parse(`${pair.to}T00:00:00.000Z`);
  if (Number.isNaN(startMidnight) || Number.isNaN(endMidnight)) return null;
  const startMs = startMidnight - offsetMinutes * 60_000;
  const endExclusiveMs = endMidnight - offsetMinutes * 60_000 + 86_400_000;
  const days = Math.round((endMidnight - startMidnight) / 86_400_000) + 1;
  return {
    gte: new Date(startMs),
    lt: new Date(endExclusiveMs),
    from: pair.from,
    to: pair.to,
    days,
  };
}

/**
 * Converts a raw HTTP User-Agent string into a clean operator-friendly label.
 */
export function parseReadableDevice(userAgent: string): ReadableDeviceInfo {
  const ua = (userAgent || "").trim();
  if (!ua) {
    return { label: "Unknown Device", category: "unknown" };
  }

  if (/WhatsApp/i.test(ua)) {
    return { label: "WhatsApp Preview", category: "bot" };
  }
  if (/TelegramBot/i.test(ua)) {
    return { label: "Telegram Preview", category: "bot" };
  }
  if (/Slackbot/i.test(ua)) {
    return { label: "Slack Preview", category: "bot" };
  }
  if (/(curl\/|python-requests|undici|node-fetch|HeadlessChrome|Playwright)/i.test(ua)) {
    return { label: "API / Script", category: "bot" };
  }
  if (/(bot|crawler|spider|facebookexternalhit|Googlebot|bingbot)/i.test(ua)) {
    return { label: "Preview Bot", category: "bot" };
  }

  const pickBrowser = (isAppleMobile = false) => {
    if (/CriOS/i.test(ua)) return "Chrome";
    if (/FxiOS/i.test(ua)) return "Firefox";
    if (/EdgiOS|EdgA|Edg\//i.test(ua)) return "Edge";
    if (/SamsungBrowser/i.test(ua)) return "Samsung";
    if (/OPR\//i.test(ua)) return "Opera";
    if (/Firefox\//i.test(ua)) return "Firefox";
    if (/Chrome\//i.test(ua)) return "Chrome";
    if (/Safari\//i.test(ua)) return "Safari";
    return isAppleMobile ? "In-App" : "Browser";
  };

  if (/iPhone/i.test(ua)) {
    return { label: `iPhone · ${pickBrowser(true)}`, category: "mobile" };
  }
  if (/iPad/i.test(ua)) {
    return { label: `iPad · ${pickBrowser(true)}`, category: "tablet" };
  }
  if (/Android/i.test(ua)) {
    const isPhone = /Mobile/i.test(ua);
    return {
      label: `${isPhone ? "Android" : "Android Tablet"} · ${pickBrowser()}`,
      category: isPhone ? "mobile" : "tablet",
    };
  }
  if (/Windows NT/i.test(ua)) {
    return { label: `Windows · ${pickBrowser()}`, category: "desktop" };
  }
  if (/Macintosh|Mac OS X/i.test(ua)) {
    return { label: `macOS · ${pickBrowser()}`, category: "desktop" };
  }
  if (/CrOS/i.test(ua)) {
    return { label: "Chromebook · Chrome", category: "desktop" };
  }
  if (/Linux/i.test(ua)) {
    return { label: `Linux · ${pickBrowser()}`, category: "desktop" };
  }

  return { label: ua.slice(0, 32), category: "unknown" };
}

export function formatGeoLocation(
  city?: string | null,
  region?: string | null,
  country?: string | null
): { label: string; detail: string; hasGeo: boolean } {
  const c = (city || "").trim();
  const r = (region || "").trim();
  const co = (country || "").trim().toUpperCase();

  if (!c && !r && !co) {
    return { label: "Direct / Local", detail: "", hasGeo: false };
  }

  const label = [c || r, co].filter(Boolean).join(", ") || c || r || co;
  const detail = [c, r, co].filter(Boolean).join(", ");
  return { label, detail, hasGeo: true };
}
