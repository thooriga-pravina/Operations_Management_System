import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getRoleLabel,
  QC_WRITE_ROLES,
  RETURNS_WRITE_ROLES,
} from "@/lib/roles";
import { saveAttachmentFile } from "@/lib/storage";

export async function POST(request: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const rawKind = formData.get("kind");
    const kind =
      rawKind === "dispatch" || rawKind === "return" ? rawKind : "quality";

    const allowedRoles =
      kind === "quality" ? QC_WRITE_ROLES : RETURNS_WRITE_ROLES;
    if (!allowedRoles.includes(user.role)) {
      return NextResponse.json(
        {
          error: `Forbidden: ${getRoleLabel(user.role)} accounts cannot upload ${kind} attachments.`,
        },
        { status: 403 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Attachment file is required." },
        { status: 400 }
      );
    }

    const saved = await saveAttachmentFile(file);
    const record = await prisma.attachment.create({
      data: {
        kind,
        fileName: saved.fileName,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
        storageKey: saved.storageKey,
      },
      select: {
        id: true,
        kind: true,
        fileName: true,
        mimeType: true,
        sizeBytes: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ attachment: record }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to save attachment.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
