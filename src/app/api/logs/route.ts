import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { OVERVIEW_READ_ROLES } from "@/lib/roles";
import { queryScanLogs } from "@/lib/scan-logs-server";
import { ensureSeeded } from "@/lib/seed";

export async function GET(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    OVERVIEW_READ_ROLES,
    "view Scan Activity Logs"
  );
  if ("response" in guard) return guard.response;

  const sp = request.nextUrl.searchParams;
  const data = await queryScanLogs({
    bag: sp.get("bag"),
    scanPreset: sp.get("scanPreset"),
    scanDate: sp.get("scanDate"),
    scanFrom: sp.get("scanFrom"),
    scanTo: sp.get("scanTo"),
    packedDate: sp.get("packedDate"),
    packedFrom: sp.get("packedFrom"),
    packedTo: sp.get("packedTo"),
    role: sp.get("role"),
    codeType: sp.get("codeType"),
    q: sp.get("q"),
    tzOffset: sp.get("tzOffset"),
  });

  return NextResponse.json(data);
}
