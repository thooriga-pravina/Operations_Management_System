import crypto from "node:crypto";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { prisma } from "@/lib/prisma";

export const SESSION_COOKIE_NAME = "dualscan_session";

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: "admin" | "staff";
}

function getSecretBytes(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET ||
    (process.env.NODE_ENV !== "production"
      ? "dualscan-local-dev-secret-key-please-change-in-production-8472"
      : "");
  if (!secret) {
    throw new Error("AUTH_SECRET environment variable must be set in production.");
  }
  return new TextEncoder().encode(secret);
}

/**
 * Creates a signed 7-day JWT session token for an authenticated team member.
 */
export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    userId: payload.userId,
    email: payload.email,
    name: payload.name,
    role: payload.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecretBytes());
}

/**
 * Verifies a JWT session token and extracts the staff payload, or returns null.
 */
export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecretBytes());
    if (
      typeof payload.userId !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.name !== "string" ||
      (payload.role !== "admin" && payload.role !== "staff")
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      email: payload.email,
      name: payload.name,
      role: payload.role,
    };
  } catch {
    return null;
  }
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

/**
 * Creates a short-lived HMAC-signed token binding a public scan render to a specific image ID.
 */
export function signPublicImageToken(qrToken: string, imageId: string): string {
  const exp = Math.floor(Date.now() / 1000) + 120;
  const body = `${qrToken}.${imageId}.${exp}`;
  const sig = crypto
    .createHmac("sha256", getSecretBytes())
    .update(body)
    .digest("base64url");
  return `${imageId}.${exp}.${sig}`;
}

/**
 * Validates a short-lived public image signature for the given qrToken.
 */
export function verifyPublicImageToken(
  qrToken: string,
  signed: string | null
): string | null {
  if (!signed) return null;
  const parts = signed.split(".");
  if (parts.length !== 3) return null;
  const [imageId, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!imageId || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return null;
  }
  const expectedSig = crypto
    .createHmac("sha256", getSecretBytes())
    .update(`${qrToken}.${imageId}.${expStr}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return imageId;
}

/**
 * Hashes a client IP address for privacy-safe scan auditing.
 */
export function hashClientIp(ip: string | null): string {
  if (!ip) return "";
  return crypto.createHash("sha256").update(ip).digest("hex").slice(0, 12);
}
