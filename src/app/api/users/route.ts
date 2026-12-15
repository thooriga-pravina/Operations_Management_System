import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireApiRoles } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ADMIN_ONLY_ROLES, isValidUserRole } from "@/lib/roles";
import { ensureSeeded } from "@/lib/seed";

function sanitizeEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function countOtherActiveAdmins(excludeUserId?: string): Promise<number> {
  return prisma.user.count({
    where: {
      role: "admin",
      active: true,
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
    },
  });
}

export async function GET() {
  await ensureSeeded();
  const guard = await requireApiRoles(ADMIN_ONLY_ROLES, "view user accounts");
  if ("response" in guard) return guard.response;

  const users = await prisma.user.findMany({
    orderBy: [{ active: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      active: true,
      createdAt: true,
      _count: {
        select: { bags: true, scanLogs: true },
      },
    },
  });

  return NextResponse.json({
    users: users.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      active: u.active,
      createdAt: u.createdAt.toISOString(),
      bagsCount: u._count.bags,
      scansCount: u._count.scanLogs,
    })),
  });
}

export async function POST(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(ADMIN_ONLY_ROLES, "create team accounts");
  if ("response" in guard) return guard.response;

  const body = (await request.json()) as {
    email?: string;
    name?: string;
    password?: string;
    role?: string;
  };

  const email = sanitizeEmail(body.email);
  const name = (body.name ?? "").trim();
  const password = body.password ?? "";
  const role = body.role ?? "";

  if (!isValidEmailFormat(email)) {
    return NextResponse.json(
      { error: "Please enter a valid work email address." },
      { status: 400 }
    );
  }
  if (!name) {
    return NextResponse.json(
      { error: "Employee name is required." },
      { status: 400 }
    );
  }
  if (password.length < 8) {
    return NextResponse.json(
      { error: "Password must be at least 8 characters long." },
      { status: 400 }
    );
  }
  if (!isValidUserRole(role)) {
    return NextResponse.json(
      { error: "Please select a valid department role." },
      { status: 400 }
    );
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return NextResponse.json(
      { error: `An account with email "${email}" already exists.` },
      { status: 409 }
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const created = await prisma.user.create({
    data: {
      email,
      name,
      passwordHash,
      role,
      active: true,
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      active: true,
      createdAt: true,
    },
  });

  return NextResponse.json(
    {
      user: {
        ...created,
        createdAt: created.createdAt.toISOString(),
        bagsCount: 0,
        scansCount: 0,
      },
    },
    { status: 201 }
  );
}

export async function PATCH(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(ADMIN_ONLY_ROLES, "update team roles");
  if ("response" in guard) return guard.response;

  const body = (await request.json()) as {
    id?: string;
    name?: string;
    role?: string;
    active?: boolean;
    password?: string;
  };

  const targetId = body.id?.trim() ?? "";
  if (!targetId) {
    return NextResponse.json({ error: "User id is required." }, { status: 400 });
  }

  const target = await prisma.user.findUnique({ where: { id: targetId } });
  if (!target) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  const nextRole =
    body.role !== undefined
      ? isValidUserRole(body.role)
        ? body.role
        : null
      : target.role;

  if (nextRole === null) {
    return NextResponse.json(
      { error: "Invalid department role." },
      { status: 400 }
    );
  }

  const nextActive =
    typeof body.active === "boolean" ? body.active : target.active;

  if (target.id === guard.user.id && (!nextActive || nextRole !== "admin")) {
    return NextResponse.json(
      {
        error:
          "You cannot deactivate your own account or remove your own Plant Admin access.",
      },
      { status: 400 }
    );
  }

  if (
    target.role === "admin" &&
    target.active &&
    (nextRole !== "admin" || !nextActive)
  ) {
    const remainingAdmins = await countOtherActiveAdmins(target.id);
    if (remainingAdmins === 0) {
      return NextResponse.json(
        { error: "At least one active Plant Admin account must remain." },
        { status: 400 }
      );
    }
  }

  const data: {
    name?: string;
    role?: string;
    active?: boolean;
    passwordHash?: string;
  } = {};

  if (typeof body.name === "string" && body.name.trim()) {
    data.name = body.name.trim();
  }
  if (body.role !== undefined) {
    data.role = nextRole;
  }
  if (typeof body.active === "boolean") {
    data.active = nextActive;
  }
  if (typeof body.password === "string" && body.password.length > 0) {
    if (body.password.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters long." },
        { status: 400 }
      );
    }
    data.passwordHash = await bcrypt.hash(body.password, 12);
  }

  const updated = await prisma.user.update({
    where: { id: target.id },
    data,
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      active: true,
      createdAt: true,
      _count: { select: { bags: true, scanLogs: true } },
    },
  });

  return NextResponse.json({
    user: {
      id: updated.id,
      email: updated.email,
      name: updated.name,
      role: updated.role,
      active: updated.active,
      createdAt: updated.createdAt.toISOString(),
      bagsCount: updated._count.bags,
      scansCount: updated._count.scanLogs,
    },
  });
}

export async function DELETE(request: NextRequest) {
  await ensureSeeded();
  const guard = await requireApiRoles(ADMIN_ONLY_ROLES, "remove team accounts");
  if ("response" in guard) return guard.response;

  const idParam = request.nextUrl.searchParams.get("id")?.trim() ?? "";
  let bodyId = "";
  if (!idParam) {
    try {
      const parsed = (await request.json()) as { id?: string };
      bodyId = parsed.id?.trim() ?? "";
    } catch {
      bodyId = "";
    }
  }
  const targetId = idParam || bodyId;
  if (!targetId) {
    return NextResponse.json({ error: "User id is required." }, { status: 400 });
  }

  if (targetId === guard.user.id) {
    return NextResponse.json(
      { error: "You cannot delete your own logged-in account." },
      { status: 400 }
    );
  }

  const target = await prisma.user.findUnique({
    where: { id: targetId },
    include: { _count: { select: { bags: true } } },
  });
  if (!target) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  if (target.role === "admin" && target.active) {
    const remainingAdmins = await countOtherActiveAdmins(target.id);
    if (remainingAdmins === 0) {
      return NextResponse.json(
        { error: "At least one active Plant Admin account must remain." },
        { status: 400 }
      );
    }
  }

  if (target._count.bags > 0) {
    return NextResponse.json(
      {
        error: `Cannot delete ${target.name} because they created ${target._count.bags} bag record(s). Deactivate their account instead to preserve plant history.`,
      },
      { status: 400 }
    );
  }

  await prisma.user.delete({ where: { id: target.id } });
  return NextResponse.json({ deletedId: target.id });
}
