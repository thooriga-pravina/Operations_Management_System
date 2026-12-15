import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getRoleHomePath } from "@/lib/roles";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/session-token";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/barcodes",
  "/opening-stock",
  "/packing",
  "/quality",
  "/orders",
  "/dispatch-plan",
  "/dispatch",
  "/dispatch-qc",
  "/invoices",
  "/returns",
  "/stock",
  "/transfer",
  "/lots",
  "/settings",
  "/scanner",
  "/logs",
];

function clearSessionIfPresent(
  response: NextResponse,
  hasToken: boolean
): NextResponse {
  if (hasToken) {
    response.cookies.delete(SESSION_COOKIE_NAME);
  }
  return response;
}

/**
 * Protects internal operations pages while leaving public QR routes (/q/*) open.
 * Verifies the signed session JWT locally to avoid adding a DB round-trip per
 * navigation; protected server pages and APIs verify the user record in Postgres.
 */
export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);
  const reauthRequested = searchParams.get("reauth") === "1";
  const isAuthenticated = Boolean(session) && !reauthRequested;

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (isProtected && !session) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return clearSessionIfPresent(
      NextResponse.redirect(loginUrl),
      Boolean(token)
    );
  }

  if (pathname === "/") {
    const dest =
      isAuthenticated && session ? getRoleHomePath(session.role) : "/login";
    const response = NextResponse.redirect(new URL(dest, request.url));
    return isAuthenticated
      ? response
      : clearSessionIfPresent(response, Boolean(token));
  }

  if (pathname === "/login") {
    if (isAuthenticated && session) {
      return NextResponse.redirect(
        new URL(getRoleHomePath(session.role), request.url)
      );
    }
    return clearSessionIfPresent(NextResponse.next(), Boolean(token));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/dashboard/:path*",
    "/barcodes/:path*",
    "/opening-stock/:path*",
    "/packing/:path*",
    "/quality/:path*",
    "/orders/:path*",
    "/dispatch-plan/:path*",
    "/dispatch/:path*",
    "/dispatch-qc/:path*",
    "/invoices/:path*",
    "/returns/:path*",
    "/stock/:path*",
    "/transfer/:path*",
    "/lots/:path*",
    "/settings/:path*",
    "/scanner/:path*",
    "/logs/:path*",
    "/login",
  ],
};
