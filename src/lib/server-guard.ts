import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/lib/auth";
import { ensureSeeded } from "@/lib/seed";

/**
 * Ensures database is seeded and returns the verified logged-in team user,
 * redirecting to /login if unauthenticated.
 */
export async function requireServerUser() {
  await ensureSeeded();
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}
