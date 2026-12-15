import type { ReactElement } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AccessRestricted } from "@/components/AccessRestricted";
import { AppShell } from "@/components/AppShell";
import {
  getAuthenticatedUser,
  getSession,
  type AuthenticatedUser,
} from "@/lib/auth";
import { canAccessRoute, findRouteAccessRule } from "@/lib/roles";
import { ensureSeeded } from "@/lib/seed";

/**
 * Waits for an incoming request, returns the verified logged-in team user
 * (redirecting to /login if unauthenticated, inactive, or stale), and ensures baseline seed state.
 */
export async function requireServerUser(): Promise<AuthenticatedUser> {
  await connection();
  const user = await getAuthenticatedUser();
  if (!user) {
    const staleSession = await getSession();
    redirect(staleSession ? "/login?reauth=1" : "/login");
  }
  await ensureSeeded();
  return user;
}

/**
 * Verifies user session AND department permission for a specific page route.
 * Returns `restrictedView` when authenticated under a role without access to `pathname`.
 */
export async function requirePageAccess(pathname: string): Promise<{
  user: AuthenticatedUser;
  restrictedView: ReactElement | null;
}> {
  const user = await requireServerUser();
  if (canAccessRoute(user.role, pathname)) {
    return { user, restrictedView: null };
  }

  const rule = findRouteAccessRule(pathname);
  return {
    user,
    restrictedView: (
      <AppShell user={user}>
        <AccessRestricted
          userRole={user.role}
          areaTitle={rule?.title ?? "Restricted Area"}
          allowedRoles={rule?.roles ?? ["admin"]}
        />
      </AppShell>
    ),
  };
}
