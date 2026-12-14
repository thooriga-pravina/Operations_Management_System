import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteUploadedImage } from "@/lib/storage";

export async function DELETE(
  _request: NextRequest,
  ctx: RouteContext<"/api/images/[id]">
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await ctx.params;
  const image = await prisma.publicImage.findUnique({ where: { id } });
  if (!image) {
    return NextResponse.json({ ok: true });
  }
  if (image.isBuiltIn) {
    return NextResponse.json(
      { error: "Built-in default showcase images cannot be deleted." },
      { status: 400 }
    );
  }

  await deleteUploadedImage(image.storageKey);

  const fallback = await prisma.publicImage.findFirst({
    where: { isBuiltIn: true },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });

  await prisma.$transaction(async (tx) => {
    const cfg = await tx.masterConfig.findUnique({
      where: { id: "default" },
      select: { defaultPublicImageId: true },
    });
    if (cfg?.defaultPublicImageId === id) {
      await tx.masterConfig.update({
        where: { id: "default" },
        data: { defaultPublicImageId: fallback?.id ?? null },
      });
    }
    await tx.publicImage.delete({ where: { id } });
  });

  return NextResponse.json({ ok: true });
}
