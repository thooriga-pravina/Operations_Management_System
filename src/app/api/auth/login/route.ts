import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getRoleHomePath,
  normalizeUserRole,
} from "@/lib/roles";
import { ensureSeeded } from "@/lib/seed";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const DUMMY_HASH =
  "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

function getRateKey(request: NextRequest, email: string): string {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local";
  return `${ip}:${email}`;
}

async function isRateLimited(key: string): Promise<boolean> {
  const now = new Date();
  const entry = await prisma.loginAttempt.findUnique({
    where: { rateKey: key },
  });
  if (!entry) return false;
  if (entry.resetAt <= now) {
    await prisma.loginAttempt.deleteMany({
      where: { rateKey: key, resetAt: { lte: now } },
    });
    return false;
  }
  return entry.count >= MAX_ATTEMPTS;
}

async function recordFailure(key: string): Promise<void> {
  const now = new Date();
  const nextResetAt = new Date(now.getTime() + WINDOW_MS);

  await prisma.$executeRaw`
    INSERT INTO "LoginAttempt" ("rateKey", "count", "resetAt", "updatedAt")
    VALUES (${key}, 1, ${nextResetAt}, ${now})
    ON CONFLICT ("rateKey") DO UPDATE
    SET
      "count" = CASE
        WHEN "LoginAttempt"."resetAt" <= ${now} THEN 1
        ELSE "LoginAttempt"."count" + 1
      END,
      "resetAt" = CASE
        WHEN "LoginAttempt"."resetAt" <= ${now} THEN EXCLUDED."resetAt"
        ELSE "LoginAttempt"."resetAt"
      END,
      "updatedAt" = ${now}
  `;

  // Opportunistically clean expired windows so stale rows do not accumulate.
  if (Math.random() < 0.05) {
    await prisma.loginAttempt.deleteMany({
      where: { resetAt: { lt: now } },
    });
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureSeeded();

    const body = (await request.json()) as {
      email?: string;
      password?: string;
    };
    const email = body.email?.trim().toLowerCase() ?? "";
    const password = body.password ?? "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const rateKey = getRateKey(request, email);
    if (await isRateLimited(rateKey)) {
      return NextResponse.json(
        {
          error:
            "Too many failed sign-in attempts. Please wait 15 minutes and try again.",
        },
        { status: 429 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
    });

    const passwordMatches = user
      ? await bcrypt.compare(password, user.passwordHash)
      : await bcrypt.compare(password, DUMMY_HASH);

    if (!user || !user.active || !passwordMatches) {
      await recordFailure(rateKey);
      return NextResponse.json(
        {
          error:
            user && !user.active
              ? "This account has been deactivated by an administrator."
              : "Invalid email or password.",
        },
        { status: user && !user.active ? 403 : 401 }
      );
    }

    await prisma.loginAttempt.deleteMany({ where: { rateKey } });

    const role = normalizeUserRole(user.role);
    const homePath = getRoleHomePath(role);
    const token = await signSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role,
    });

    const isHttps =
      request.nextUrl.protocol === "https:" ||
      request.headers.get("x-forwarded-proto") === "https";

    const response = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role,
      },
      homePath,
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "Unable to sign in right now." },
      { status: 500 }
    );
  }
}
