import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

export const instant = false;

async function HomeRedirect() {
  await connection();
  return redirect("/dashboard");
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f5f7fa] text-sm text-slate-500">
          Loading Quicklime Operations...
        </div>
      }
    >
      <HomeRedirect />
    </Suspense>
  );
}
