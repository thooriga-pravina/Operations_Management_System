import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { hashClientIp, verifyPublicImageToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getMasterSnapshot } from "@/lib/quicklime-server";
import { ensureSeeded } from "@/lib/seed";
import { readStoredImage } from "@/lib/storage";

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/public-image/[token]">
) {
  await ensureSeeded();
  const { token } = await ctx.params;

  const [master, bag] = await Promise.all([
    getMasterSnapshot(),
    prisma.bag.findUnique({
      where: { qrToken: token },
      include: { publicImage: true },
    }),
  ]);

  if (!bag || !bag.isActive) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const signedParam = request.nextUrl.searchParams.get("s");
  const signedImageId = verifyPublicImageToken(token, signedParam);

  const imageId =
    signedImageId ?? bag.publicImageId ?? master.defaultPublicImageId;
  if (!imageId) {
    return NextResponse.json({ error: "No image attached" }, { status: 404 });
  }

  const image = await prisma.publicImage.findUnique({
    where: { id: imageId },
    select: { id: true, storageKey: true, mimeType: true },
  });
  if (!image) {
    return NextResponse.json({ error: "Image not found" }, { status: 404 });
  }

  if (!signedImageId) {
    const rawIp =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip") ??
      null;
    const userAgent = (request.headers.get("user-agent") ?? "").slice(0, 180);

    await prisma.scanLog.create({
      data: {
        bagId: bag.id,
        barcodeNo: bag.barcodeNo,
        codeType: "qr",
        viewerRole: "public",
        servedMode: "direct_image",
        servedImageId: image.id,
        ipHash: hashClientIp(rawIp),
        userAgent,
      },
    });
  }

  try {
    const bytes = await readStoredImage(image.storageKey);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": image.mimeType,
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
      },
    });
  } catch {
    return NextResponse.json({ error: "Image unavailable" }, { status: 404 });
  }
}
