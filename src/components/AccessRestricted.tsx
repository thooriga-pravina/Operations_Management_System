import Link from "next/link";
import { ArrowRight, ShieldAlert } from "lucide-react";
import {
  canAccessRoute,
  getRoleHomePath,
  getRoleLabel,
  type UserRole,
} from "@/lib/roles";

export function AccessRestricted({
  userRole,
  areaTitle,
  allowedRoles,
}: {
  userRole: UserRole;
  areaTitle: string;
  allowedRoles: readonly UserRole[];
}) {
  const homePath = getRoleHomePath(userRole);
  const roleNames = allowedRoles
    .filter((r) => r !== "staff")
    .map((r) => getRoleLabel(r))
    .join(", ");

  return (
    <div className="mx-auto max-w-lg py-10">
      <div className="rounded-3xl border border-rose-200 bg-white p-6 text-center shadow-xs sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-lg font-bold text-zinc-950">
          Department Access Restricted
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-zinc-600 sm:text-sm">
          Your account is signed in as{" "}
          <strong className="text-zinc-950">{getRoleLabel(userRole)}</strong>.
          Access to <strong className="text-zinc-950">{areaTitle}</strong> is
          limited to: <span className="font-medium text-zinc-800">{roleNames}</span>.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Link
            href={homePath}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-teal-800"
          >
            <span>Go to My Workspace</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          {canAccessRoute(userRole, "/dashboard") && (
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50"
            >
              Overview Dashboard
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
