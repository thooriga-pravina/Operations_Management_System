import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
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

/**
 * Reads and verifies the HTTP-only session cookie on the current request.
 */
export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(raw);
}

/**
 * Verifies both the signed session cookie and that the user exists in the database.
 */
export async function getAuthenticatedUser() {
  const session = await getSession();
  if (!session) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, name: true, role: true },
  });
  if (!user) return null;
  return user;
}
