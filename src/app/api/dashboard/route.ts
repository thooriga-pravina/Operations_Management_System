import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { computeDashboardSnapshot } from "@/lib/quicklime-server";
import { OVERVIEW_READ_ROLES } from "@/lib/roles";
import { ensureSeeded } from "@/lib/seed";

export async function GET(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    OVERVIEW_READ_ROLES,
    "view Operations Dashboard"
  );
  if ("response" in guard) return guard.response;

  const today = new Date().toISOString().slice(0, 10);
  const mode =
    request.nextUrl.searchParams.get("mode") === "month" ? "month" : "date";
  const selectedDate = request.nextUrl.searchParams.get("date") || today;
  const selectedMonth =
    request.nextUrl.searchParams.get("month") || today.slice(0, 7);

  const snapshot = await computeDashboardSnapshot(
    mode,
    selectedDate,
    selectedMonth
  );
  return NextResponse.json(snapshot);
}
