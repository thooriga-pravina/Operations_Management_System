import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { computeDashboardSnapshot } from "@/lib/quicklime-server";
import { ensureSeeded } from "@/lib/seed";

export async function GET(request: NextRequest) {
  await ensureSeeded();
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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
