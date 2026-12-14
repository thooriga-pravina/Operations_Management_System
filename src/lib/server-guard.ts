import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { ensureSeeded } from "@/lib/seed";

/**
 * Waits for an incoming request, returns the verified logged-in team user
 * (redirecting to /login if unauthenticated), and ensures baseline seed state.
 */
export async function requireServerUser() {
  await connection();
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/login");
  }
  await ensureSeeded();
  return user;
}
