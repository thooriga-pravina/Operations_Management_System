import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { ScannerClient } from "@/components/ScannerClient";
import { requireServerUser } from "@/lib/server-guard";

async function ScannerContent() {
  const user = await requireServerUser();
  return (
    <AppShell user={user}>
      <Suspense
        fallback={
          <div className="h-96 animate-pulse rounded-2xl bg-white p-6" />
        }
      >
        <ScannerClient userRole={user.role} />
      </Suspense>
    </AppShell>
  );
}

export default function ScannerPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 p-8 text-sm text-slate-500">
          Loading scanner...
        </div>
      }
    >
      <ScannerContent />
    </Suspense>
  );
}
