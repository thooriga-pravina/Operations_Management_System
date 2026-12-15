import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PACKING_WRITE_ROLES } from "@/lib/roles";
import { ensureSeeded } from "@/lib/seed";
import { saveUploadedImage } from "@/lib/storage";

export async function GET() {
  await ensureSeeded();
  const guard = await requireApiRoles(
    PACKING_WRITE_ROLES,
    "view QR showcase images"
  );
  if ("response" in guard) return guard.response;

  const images = await prisma.publicImage.findMany({
    orderBy: [{ isBuiltIn: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      label: true,
      mimeType: true,
      isBuiltIn: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ images });
}

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    PACKING_WRITE_ROLES,
    "upload QR showcase images"
  );
  if ("response" in guard) return guard.response;

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const rawLabel = formData.get("label");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Image file is required." },
        { status: 400 }
      );
    }

    const { storageKey, mimeType } = await saveUploadedImage(file);
    const label =
      typeof rawLabel === "string" && rawLabel.trim().length > 0
        ? rawLabel.trim().slice(0, 80)
        : file.name.replace(/\.[^.]+$/, "").slice(0, 80) || "Public Image";

    const image = await prisma.publicImage.create({
      data: {
        label,
        storageKey,
        mimeType,
        isBuiltIn: false,
      },
      select: {
        id: true,
        label: true,
        mimeType: true,
        isBuiltIn: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ image }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to upload image.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
