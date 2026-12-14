import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getAuthenticatedUser, getSession } from "@/lib/auth";
import { ensureSeeded } from "@/lib/seed";

/**
 * Waits for an incoming request, returns the verified logged-in team user
 * (redirecting to /login if unauthenticated or stale), and ensures baseline seed state.
 */
export async function requireServerUser() {
  await connection();
  const user = await getAuthenticatedUser();
  if (!user) {
    const staleSession = await getSession();
    redirect(staleSession ? "/login?reauth=1" : "/login");
  }
  await ensureSeeded();
  return user;
}
