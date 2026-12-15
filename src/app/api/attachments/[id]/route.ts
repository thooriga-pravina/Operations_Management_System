import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getRoleLabel,
  QC_WRITE_ROLES,
  RETURNS_WRITE_ROLES,
} from "@/lib/roles";
import { deleteAttachmentFile, readAttachmentFile } from "@/lib/storage";

export async function GET(
  _request: NextRequest,
  ctx: RouteContext<"/api/attachments/[id]">
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await ctx.params;
  const att = await prisma.attachment.findUnique({ where: { id } });
  if (!att) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const bytes = await readAttachmentFile(att.storageKey);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": att.mimeType,
        "Content-Disposition": `attachment; filename="${att.fileName.replace(/"/g, "")}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "File unavailable" }, { status: 404 });
  }
}

export async function DELETE(
  _request: NextRequest,
  ctx: RouteContext<"/api/attachments/[id]">
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await ctx.params;
  const att = await prisma.attachment.findUnique({ where: { id } });
  if (!att) {
    return NextResponse.json({ ok: true });
  }

  const allowedRoles =
    att.kind === "quality" ? QC_WRITE_ROLES : RETURNS_WRITE_ROLES;
  if (!allowedRoles.includes(user.role)) {
    return NextResponse.json(
      {
        error: `Forbidden: ${getRoleLabel(user.role)} accounts cannot delete ${att.kind} attachments.`,
      },
      { status: 403 }
    );
  }

  await deleteAttachmentFile(att.storageKey);
  await prisma.attachment.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
