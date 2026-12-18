import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getAuthenticatedUser, requireApiRoles } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sanitizePublicFields } from "@/lib/quicklime";
import { getMasterSnapshot } from "@/lib/quicklime-server";
import {
  ADMIN_ONLY_ROLES,
  getRoleLabel,
  PACKING_WRITE_ROLES,
} from "@/lib/roles";
import { ensureSeeded } from "@/lib/seed";

export async function GET() {
  await ensureSeeded();
  const guard = await requireApiRoles(
    ADMIN_ONLY_ROLES,
    "read master configuration"
  );
  if ("response" in guard) return guard.response;

  const master = await getMasterSnapshot();
  return NextResponse.json({ master });
}

export async function PATCH(request: NextRequest) {
  await ensureSeeded();
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as Record<string, unknown>;
  const adminOnlyKeys = [
    "kilns",
    "screens",
    "sizes",
    "silos",
    "shifts",
    "qualities",
    "locations",
    "shelfLife",
    "w1",
    "w2",
    "dead",
    "defaultPackingPersonId",
    "defaultQualityControllerId",
    "defaultPublicViewMode",
    "defaultPublicImageId",
    "defaultPublicRedirectUrl",
    "publicBrandTitle",
    "publicFooterNote",
    "publicVisibleFields",
    "applyToAllBags",
  ];
  if (
    adminOnlyKeys.some((k) => body[k] !== undefined) &&
    user.role !== "admin"
  ) {
    return NextResponse.json(
      {
        error:
          "Forbidden: Only Plant Admin can modify workspace master or global customer QR settings.",
      },
      { status: 403 }
    );
  }
  if (!PACKING_WRITE_ROLES.includes(user.role)) {
    return NextResponse.json(
      {
        error: `Forbidden: ${getRoleLabel(user.role)} accounts cannot update migration state.`,
      },
      { status: 403 }
    );
  }
  const data: Record<string, unknown> = {};

  const listKeys = [
    "kilns",
    "screens",
    "sizes",
    "silos",
    "shifts",
    "qualities",
    "locations",
  ] as const;
  for (const key of listKeys) {
    if (Array.isArray(body[key])) {
      const cleaned = (body[key] as unknown[])
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.trim())
        .filter(Boolean);
      if (cleaned.length > 0) {
        data[key] = JSON.stringify(cleaned);
      }
    }
  }

  for (const numKey of ["shelfLife", "w1", "w2", "dead"] as const) {
    if (typeof body[numKey] === "number" && Number.isFinite(body[numKey])) {
      data[numKey] = Math.max(0, Math.round(body[numKey] as number));
    }
  }

  for (const strKey of [
    "defaultPackingPersonId",
    "defaultQualityControllerId",
    "defaultPublicRedirectUrl",
    "publicBrandTitle",
    "publicFooterNote",
  ] as const) {
    if (typeof body[strKey] === "string") {
      data[strKey] = (body[strKey] as string).trim();
    }
  }

  if (body.publicVisibleFields !== undefined) {
    const cleanedFields = sanitizePublicFields(body.publicVisibleFields);
    if (cleanedFields) {
      data.publicVisibleFields = JSON.stringify(cleanedFields);
    }
  }

  if (
    typeof body.defaultPublicViewMode === "string" &&
    ["customer_card", "image_only", "image_and_card", "redirect"].includes(
      body.defaultPublicViewMode
    )
  ) {
    data.defaultPublicViewMode = body.defaultPublicViewMode;
  }

  if (body.defaultPublicImageId !== undefined) {
    data.defaultPublicImageId =
      typeof body.defaultPublicImageId === "string" &&
      body.defaultPublicImageId.trim()
        ? body.defaultPublicImageId.trim()
        : null;
  }

  if (typeof body.openingMigrationClosed === "boolean") {
    data.openingMigrationClosed = body.openingMigrationClosed;
  }

  await prisma.masterConfig.update({
    where: { id: "default" },
    data,
  });

  if (body.applyToAllBags === true) {
    await prisma.bag.updateMany({
      data: {
        publicViewMode: "inherit",
        publicImageId: null,
        publicRedirectUrl: "",
        publicVisibleFields: "",
        stealthMode: false,
      },
    });
  }

  const master = await getMasterSnapshot();
  return NextResponse.json({ master });
}

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(
    ADMIN_ONLY_ROLES,
    "manage plant teams, transporters, or reset operational data"
  );
  if ("response" in guard) return guard.response;
  const { user } = guard;

  const body = (await request.json()) as {
    action?: string;
    team?: "packing" | "quality";
    id?: string;
    employeeId?: string;
    name?: string;
    designation?: string;
    active?: boolean;
    code?: string;
    contact?: string;
    mobile?: string;
    altMobile?: string;
    email?: string;
    address?: string;
    gst?: string;
    pan?: string;
    vendorId?: string;
    remarks?: string;
  };

  try {
    if (body.action === "saveTeamMember") {
      const team = body.team === "quality" ? "quality" : "packing";
      const name = body.name?.trim() ?? "";
      if (!name) {
        return NextResponse.json(
          { error: "Employee name is required." },
          { status: 400 }
        );
      }

      if (body.id) {
        await prisma.teamMember.update({
          where: { id: body.id },
          data: {
            employeeId: body.employeeId?.trim() ?? "",
            name,
            designation: body.designation?.trim() ?? "",
            active: body.active ?? true,
          },
        });
      } else {
        await prisma.teamMember.create({
          data: {
            team,
            employeeId: body.employeeId?.trim() ?? "",
            name,
            designation: body.designation?.trim() ?? "",
            active: body.active ?? true,
          },
        });
      }
    } else if (body.action === "toggleTeamMember" && body.id) {
      const m = await prisma.teamMember.findUnique({ where: { id: body.id } });
      if (m) {
        await prisma.teamMember.update({
          where: { id: m.id },
          data: { active: !m.active },
        });
      }
    } else if (body.action === "deleteTeamMember" && body.id) {
      await prisma.teamMember.delete({ where: { id: body.id } });
    } else if (body.action === "saveTransporter") {
      const name = body.name?.trim() ?? "";
      if (!name) {
        return NextResponse.json(
          { error: "Transporter name is required." },
          { status: 400 }
        );
      }
      await prisma.transporter.create({
        data: {
          code: body.code?.trim() ?? "",
          name,
          contact: body.contact?.trim() ?? "",
          mobile: body.mobile?.trim() ?? "",
          altMobile: body.altMobile?.trim() ?? "",
          email: body.email?.trim() ?? "",
          address: body.address?.trim() ?? "",
          gst: body.gst?.trim() ?? "",
          pan: body.pan?.trim() ?? "",
          vendorId: body.vendorId?.trim() ?? "",
          remarks: body.remarks?.trim() ?? "",
          active: true,
        },
      });
    } else if (body.action === "toggleTransporter" && body.id) {
      const t = await prisma.transporter.findUnique({ where: { id: body.id } });
      if (t) {
        await prisma.transporter.update({
          where: { id: t.id },
          data: { active: !t.active },
        });
      }
    } else if (body.action === "deleteTransporter" && body.id) {
      await prisma.transporter.delete({ where: { id: body.id } });
    } else if (body.action === "resetTransactionalData") {
      if (user.role !== "admin") {
        return NextResponse.json(
          { error: "Only administrators can reset operational data." },
          { status: 403 }
        );
      }
      await prisma.$transaction([
        prisma.scanLog.deleteMany(),
        prisma.stockTransfer.deleteMany(),
        prisma.customerReturn.deleteMany(),
        prisma.dispatchItem.deleteMany(),
        prisma.dispatchBatch.deleteMany(),
        prisma.dispatchPlan.deleteMany(),
        prisma.poRevision.deleteMany(),
        prisma.purchaseOrder.deleteMany(),
        prisma.customer.deleteMany(),
        prisma.bag.deleteMany(),
        prisma.barcodeToken.deleteMany(),
        prisma.attachment.deleteMany(),
        prisma.masterConfig.update({
          where: { id: "default" },
          data: { openingMigrationClosed: false },
        }),
      ]);
    } else {
      return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }

    const master = await getMasterSnapshot();
    return NextResponse.json({ master });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update master data.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
