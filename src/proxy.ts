import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
 * Verifies the session user still exists in the database so stale cookies after
 * database resets cannot cause redirect loops.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  let isAuthenticated = false;
  if (session) {
    try {
      const dbUser = await prisma.user.findUnique({
        where: { id: session.userId },
        select: { id: true },
      });
      isAuthenticated = Boolean(dbUser);
    } catch {
      isAuthenticated = false;
    }
  }

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (isProtected && !isAuthenticated) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return clearSessionIfPresent(
      NextResponse.redirect(loginUrl),
      Boolean(token)
    );
  }

  if (pathname === "/") {
    const dest = isAuthenticated ? "/dashboard" : "/login";
    const response = NextResponse.redirect(new URL(dest, request.url));
    return isAuthenticated
      ? response
      : clearSessionIfPresent(response, Boolean(token));
  }

  if (pathname === "/login") {
    if (isAuthenticated) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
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
