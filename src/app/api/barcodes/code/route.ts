import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import {
  buildPublicQrUrl,
  generateBarcodePngBuffer,
  generateBarcodeSvg,
  generateQrPngBuffer,
  generateQrSvg,
} from "@/lib/codes";
import { prisma } from "@/lib/prisma";
import { normalizeBarcode } from "@/lib/quicklime";

function resolveOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = forwardedHost || request.headers.get("host");
  const proto =
    request.headers.get("x-forwarded-proto") ||
    request.nextUrl.protocol.replace(":", "") ||
    "http";
  return host ? `${proto}://${host}` : request.nextUrl.origin;
}

export async function GET(request: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const barcodeParam = request.nextUrl.searchParams.get("barcodeNo") || "";
  const qrTokenParam = request.nextUrl.searchParams.get("qrToken") || "";
  const type = request.nextUrl.searchParams.get("type") || "qr";
  const format = request.nextUrl.searchParams.get("format") || "png";
  const download = request.nextUrl.searchParams.get("download") === "1";
  const origin =
    request.nextUrl.searchParams.get("origin")?.trim() ||
    resolveOrigin(request);

  const norm = normalizeBarcode(barcodeParam);
  const tokenRecord = norm
    ? await prisma.barcodeToken.findUnique({ where: { barcodeNo: norm } })
    : qrTokenParam
      ? await prisma.barcodeToken.findUnique({
          where: { qrToken: qrTokenParam },
        })
      : null;

  const barcodeNo = tokenRecord?.barcodeNo ?? norm;
  const qrToken = tokenRecord?.qrToken ?? qrTokenParam;

  if (type === "barcode") {
    if (!barcodeNo) {
      return NextResponse.json({ error: "Missing barcodeNo" }, { status: 400 });
    }
    if (format === "svg") {
      const svg = generateBarcodeSvg(barcodeNo);
      return new NextResponse(svg, {
        headers: {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Cache-Control": "no-store",
          ...(download
            ? {
                "Content-Disposition": `attachment; filename="barcode-${barcodeNo}.svg"`,
              }
            : {}),
        },
      });
    }
    const png = await generateBarcodePngBuffer(barcodeNo);
    return new NextResponse(new Uint8Array(png), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "no-store",
        ...(download
          ? {
              "Content-Disposition": `attachment; filename="barcode-${barcodeNo}.png"`,
            }
          : {}),
      },
    });
  }

  if (!qrToken) {
    return NextResponse.json({ error: "Missing qrToken" }, { status: 400 });
  }

  const qrUrl = buildPublicQrUrl(origin, qrToken);
  if (format === "svg") {
    const svg = await generateQrSvg(qrUrl);
    return new NextResponse(svg, {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "no-store",
        ...(download
          ? {
              "Content-Disposition": `attachment; filename="qr-${barcodeNo || qrToken}.svg"`,
            }
          : {}),
      },
    });
  }

  const png = await generateQrPngBuffer(qrUrl);
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "no-store",
      ...(download
        ? {
            "Content-Disposition": `attachment; filename="qr-${barcodeNo || qrToken}.png"`,
          }
        : {}),
    },
  });
}
