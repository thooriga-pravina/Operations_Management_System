"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Lock, ShieldCheck } from "lucide-react";

export function LoginForm({
  showDemoCredentials = false,
}: {
  showDemoCredentials?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedNext = searchParams.get("next");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as {
        error?: string;
        homePath?: string;
      };
      if (!res.ok) {
        setError(data.error || "Sign-in failed.");
        return;
      }
      const target =
        requestedNext && requestedNext.startsWith("/")
          ? requestedNext
          : data.homePath || "/dashboard";
      router.push(target);
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  function fillCredentials(demoEmail: string, demoPassword: string) {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
  }

  return (
    <div className="w-full max-w-md rounded-3xl border border-zinc-200/90 bg-white p-5 shadow-sm sm:p-8">
      <div className="mb-6 sm:mb-7">
        <div className="mb-3 lg:hidden">
          <img
            src="/easternbulk-logo.png"
            alt="EasternBulk Lime Products Private Limited"
            className="h-9 w-auto object-contain"
          />
        </div>
        <h1 className="mt-2 text-xl font-bold tracking-tight text-zinc-950 sm:text-2xl lg:mt-0">
          Sign in to EasternBulk Ops
        </h1>
        <p className="mt-1 text-xs text-zinc-500 sm:text-sm">
          Internal team workspace for QR traceability &amp; plant dispatch
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="email"
            className="mb-1.5 block text-xs font-medium text-zinc-700"
          >
            Work Email
          </label>
          <input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={
              showDemoCredentials
                ? "admin@dualscan.local"
                : "operator@company.com"
            }
            className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-base text-zinc-900 outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 sm:text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="password"
            className="mb-1.5 block text-xs font-medium text-zinc-700"
          >
            Password
          </label>
          <input
            id="password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-base text-zinc-900 outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-600/15 sm:text-sm"
          />
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-zinc-800 disabled:opacity-60"
        >
          <Lock className="h-4 w-4" />
          {loading ? "Signing in..." : "Sign In to Operations"}
        </button>
      </form>

      {showDemoCredentials && (
        <div className="mt-6 rounded-2xl border border-zinc-200/80 bg-zinc-50 p-4">
          <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
            Quick Demo Accounts
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => fillCredentials("admin@dualscan.local", "Admin123!")}
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-left text-xs transition hover:border-teal-400 hover:bg-teal-50/40"
            >
              <div className="font-semibold text-zinc-900">Admin Operator</div>
              <div className="truncate text-zinc-500">admin@dualscan.local</div>
            </button>
            <button
              type="button"
              onClick={() => fillCredentials("staff@dualscan.local", "Staff123!")}
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-left text-xs transition hover:border-teal-400 hover:bg-teal-50/40"
            >
              <div className="font-semibold text-zinc-900">Plant Staff</div>
              <div className="truncate text-zinc-500">staff@dualscan.local</div>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
