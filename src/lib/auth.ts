import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  getRoleLabel,
  normalizeUserRole,
  type UserRole,
} from "@/lib/roles";
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
  type SessionPayload,
} from "@/lib/session-token";

export {
  SESSION_COOKIE_NAME,
  type SessionPayload,
  signSessionToken,
  verifySessionToken,
  signPublicImageToken,
  verifyPublicImageToken,
  hashClientIp,
} from "@/lib/session-token";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

/**
 * Reads and verifies the HTTP-only session cookie on the current request.
 */
export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(raw);
}

/**
 * Verifies both the signed session cookie and that the active user exists in the database.
 */
export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const session = await getSession();
  if (!session) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, name: true, role: true, active: true },
  });
  if (!user || !user.active) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: normalizeUserRole(user.role),
  };
}

/**
 * Guards API routes by authentication and allowed department roles.
 */
export async function requireApiRoles(
  allowedRoles: readonly UserRole[],
  actionLabel = "perform this action"
): Promise<
  | { user: AuthenticatedUser }
  | { response: NextResponse<{ error: string }> }
> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return {
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (!allowedRoles.includes(user.role)) {
    return {
      response: NextResponse.json(
        {
          error: `Forbidden: ${getRoleLabel(user.role)} accounts cannot ${actionLabel}.`,
        },
        { status: 403 }
      ),
    };
  }
  return { user };
}
