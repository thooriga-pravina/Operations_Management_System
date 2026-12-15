import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { queryScanLogs } from "@/lib/scan-logs-server";
import { ensureSeeded } from "@/lib/seed";

export async function GET(request: NextRequest) {
  await ensureSeeded();
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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
