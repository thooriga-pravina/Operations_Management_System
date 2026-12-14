import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedUser, hashClientIp } from "@/lib/auth";
import { parseScannedCode } from "@/lib/codes";
import { prisma } from "@/lib/prisma";
import { getBagFullTraceability } from "@/lib/quicklime-server";
import { ensureSeeded } from "@/lib/seed";

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { rawCode?: string };
    const parsed = parseScannedCode(body.rawCode ?? "");
    if (!parsed) {
      return NextResponse.json(
        { error: "Please scan or enter a bag QR code or barcode number." },
        { status: 400 }
      );
    }

    const bag =
      parsed.kind === "qr"
        ? await prisma.bag.findUnique({ where: { qrToken: parsed.value } })
        : await prisma.bag.findUnique({ where: { barcodeNo: parsed.value } });

    if (!bag) {
      // Also check if it's a pre-generated unused barcode sticker
      const unused =
        parsed.kind === "qr"
          ? await prisma.barcodeToken.findUnique({
              where: { qrToken: parsed.value },
            })
          : await prisma.barcodeToken.findUnique({
              where: { barcodeNo: parsed.value },
            });

      if (unused) {
        return NextResponse.json(
          {
            error: `Sticker ${unused.barcodeNo} is pre-generated (${unused.status}) and has not been assigned to a packed bag yet.`,
          },
          { status: 404 }
        );
      }

      return NextResponse.json(
        {
          error: `No bag found for ${parsed.kind === "qr" ? "QR token" : "barcode"} "${parsed.value}".`,
        },
        { status: 404 }
      );
    }

    const rawIp =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip") ??
      null;
    const userAgent = (request.headers.get("user-agent") ?? "").slice(0, 180);

    await prisma.scanLog.create({
      data: {
        bagId: bag.id,
        barcodeNo: bag.barcodeNo,
        codeType: parsed.kind,
        viewerRole: "staff",
        servedMode: "full_traceability",
        userId: user.id,
        ipHash: hashClientIp(rawIp),
        userAgent,
      },
    });

    const traceability = await getBagFullTraceability(bag.id);
    return NextResponse.json({
      detectedType: parsed.kind,
      bag: traceability,
    });
  } catch (error) {
    console.error("Scan resolve error:", error);
    return NextResponse.json(
      { error: "Unable to resolve scanned code." },
      { status: 500 }
    );
  }
}
