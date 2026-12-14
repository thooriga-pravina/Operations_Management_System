import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { generateQrToken } from "@/lib/codes";
import { prisma } from "@/lib/prisma";
import { barcodeFromOrdinal, normalizeBarcode } from "@/lib/quicklime";
import {
  getBagFullTraceability,
  getMasterSnapshot,
} from "@/lib/quicklime-server";
import { ensureSeeded } from "@/lib/seed";

export async function GET(request: NextRequest) {
  await ensureSeeded();
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const lookup = request.nextUrl.searchParams.get("q")?.trim();
  if (lookup) {
    const norm = normalizeBarcode(lookup);
    const token = await prisma.barcodeToken.findFirst({
      where: {
        OR: [{ barcodeNo: norm || lookup }, { qrToken: lookup }],
      },
    });
    const bag = await prisma.bag.findFirst({
      where: {
        OR: [{ barcodeNo: norm || lookup }, { qrToken: lookup }],
      },
      select: { id: true },
    });
    const trace = bag ? await getBagFullTraceability(bag.id) : null;
    return NextResponse.json({ token, bag: trace });
  }

  const [master, tokens, bags] = await Promise.all([
    getMasterSnapshot(),
    prisma.barcodeToken.findMany({
      orderBy: { ordinal: "asc" },
    }),
    prisma.bag.findMany({
      orderBy: { createdAt: "desc" },
      take: 150,
      select: {
        id: true,
        barcodeNo: true,
        qrToken: true,
        size: true,
        qty: true,
        lot: true,
        quality: true,
        qualityApproved: true,
        publicViewMode: true,
        publicImageId: true,
        stealthMode: true,
        isActive: true,
        packedDate: true,
      },
    }),
  ]);

  const counts = {
    total: tokens.length,
    unused: tokens.filter((t) => t.status === "UNUSED").length,
    used: tokens.filter((t) => t.status === "USED").length,
    damaged: tokens.filter((t) => t.status === "DAMAGED").length,
    cancelled: tokens.filter((t) => t.status === "CANCELLED").length,
  };

  return NextResponse.json({
    counts,
    unusedTokens: tokens.filter((t) => t.status === "UNUSED").slice(0, 120),
    exceptionTokens: tokens
      .filter((t) => t.status === "DAMAGED" || t.status === "CANCELLED")
      .slice(-50)
      .reverse(),
    recentBags: bags,
    publicImages: master.publicImages.map(({ id, label }) => ({ id, label })),
    masterDefaults: {
      defaultPublicViewMode: master.defaultPublicViewMode,
      defaultPublicImageId: master.defaultPublicImageId,
      defaultPublicRedirectUrl: master.defaultPublicRedirectUrl,
    },
  });
}

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as { count?: number };
  const count = Number(body.count ?? 0);
  if (!Number.isInteger(count) || count < 1 || count > 200) {
    return NextResponse.json(
      { error: "Enter a sticker count between 1 and 200." },
      { status: 400 }
    );
  }

  const maxRow = await prisma.barcodeToken.aggregate({
    _max: { ordinal: true },
  });
  const startOrdinal = (maxRow._max.ordinal ?? 0) + 1;

  const created = [];
  for (let i = 0; i < count; i++) {
    const ordinal = startOrdinal + i;
    const barcodeNo = barcodeFromOrdinal(ordinal);
    if (!barcodeNo) {
      return NextResponse.json(
        { error: "Barcode sequence exhausted after Z9999." },
        { status: 400 }
      );
    }
    created.push({
      barcodeNo,
      ordinal,
      qrToken: generateQrToken(),
      status: "UNUSED",
    });
  }

  await prisma.barcodeToken.createMany({ data: created });

  return NextResponse.json({ created }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  await ensureSeeded();
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as {
    action?:
      | "markException"
      | "restoreUnused"
      | "updateBagPublicView"
      | "bulkUpdatePublicView";
    barcodeNo?: string;
    status?: "DAMAGED" | "CANCELLED";
    remarks?: string;
    bagId?: string;
    bagIds?: string[];
    publicViewMode?: string;
    publicImageId?: string | null;
    publicRedirectUrl?: string;
    stealthMode?: boolean;
    isActive?: boolean;
  };

  const validModes = [
    "inherit",
    "customer_card",
    "image_only",
    "image_and_card",
    "redirect",
  ];

  if (
    body.action === "bulkUpdatePublicView" &&
    Array.isArray(body.bagIds) &&
    body.bagIds.length > 0
  ) {
    const mode =
      body.publicViewMode && validModes.includes(body.publicViewMode)
        ? body.publicViewMode
        : undefined;
    const result = await prisma.bag.updateMany({
      where: { id: { in: body.bagIds } },
      data: {
        ...(mode ? { publicViewMode: mode } : {}),
        ...(body.publicImageId !== undefined
          ? { publicImageId: body.publicImageId || null }
          : {}),
        ...(typeof body.publicRedirectUrl === "string"
          ? { publicRedirectUrl: body.publicRedirectUrl.trim() }
          : {}),
        ...(typeof body.isActive === "boolean"
          ? { isActive: body.isActive }
          : {}),
      },
    });
    return NextResponse.json({ updatedCount: result.count });
  }

  if (body.action === "updateBagPublicView" && body.bagId) {
    const mode =
      body.publicViewMode && validModes.includes(body.publicViewMode)
        ? body.publicViewMode
        : undefined;

    const updated = await prisma.bag.update({
      where: { id: body.bagId },
      data: {
        ...(mode ? { publicViewMode: mode } : {}),
        ...(body.publicImageId !== undefined
          ? { publicImageId: body.publicImageId || null }
          : {}),
        ...(typeof body.publicRedirectUrl === "string"
          ? { publicRedirectUrl: body.publicRedirectUrl.trim() }
          : {}),
        ...(typeof body.stealthMode === "boolean"
          ? { stealthMode: body.stealthMode }
          : {}),
        ...(typeof body.isActive === "boolean"
          ? { isActive: body.isActive }
          : {}),
      },
    });
    return NextResponse.json({ bag: updated });
  }

  const norm = normalizeBarcode(body.barcodeNo);
  if (!norm) {
    return NextResponse.json(
      { error: "Enter a valid barcode number (e.g. 00001 or A0001)." },
      { status: 400 }
    );
  }

  const token = await prisma.barcodeToken.findUnique({
    where: { barcodeNo: norm },
  });
  if (!token) {
    return NextResponse.json(
      { error: `Barcode ${norm} has not been pre-generated.` },
      { status: 404 }
    );
  }
  if (token.status === "USED") {
    return NextResponse.json(
      { error: `Barcode ${norm} is already attached to a packed bag.` },
      { status: 400 }
    );
  }

  if (body.action === "restoreUnused") {
    const updated = await prisma.barcodeToken.update({
      where: { id: token.id },
      data: { status: "UNUSED", exceptionRemarks: "" },
    });
    return NextResponse.json({ token: updated });
  }

  const nextStatus =
    body.status === "DAMAGED" || body.status === "CANCELLED"
      ? body.status
      : "CANCELLED";
  const updated = await prisma.barcodeToken.update({
    where: { id: token.id },
    data: {
      status: nextStatus,
      exceptionRemarks: body.remarks?.trim() ?? "",
    },
  });
  return NextResponse.json({ token: updated });
}
