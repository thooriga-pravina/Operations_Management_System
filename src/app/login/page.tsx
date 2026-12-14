import { Suspense } from "react";
import { QrCode, ShieldCheck, ScanLine, Truck } from "lucide-react";
import { LoginForm } from "@/components/LoginForm";

export default function LoginPage() {
  const showDemoCredentials =
    process.env.NODE_ENV !== "production" ||
    process.env.ENABLE_DEMO_LOGIN === "true";

  return (
    <main className="grid min-h-screen bg-[#f7f8fa] lg:grid-cols-2">
      {/* Left Brand Showcase Panel */}
      <section className="hidden flex-col justify-between bg-zinc-950 p-10 text-white lg:flex">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-white">
            <QrCode className="h-5 w-5" />
          </span>
          <div>
            <div className="text-base font-bold tracking-tight">LimeTrace</div>
            <div className="text-xs text-zinc-400">
              Quicklime Operations &amp; Traceability Platform
            </div>
          </div>
        </div>

        <div className="max-w-md space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1 text-xs font-medium text-teal-300">
            Dual-View QR + Code 128 Infrastructure
          </div>
          <h2 className="text-3xl font-bold leading-tight tracking-tight">
            One jumbo bag sticker. Two completely distinct experiences.
          </h2>
          <p className="text-sm leading-relaxed text-zinc-400">
            Customers scanning a bag QR see a verified product card or public
            brand visual. Plant teams scanning either the QR or 1D barcode
            unlock full kiln-to-truck traceability, FIFO aging, and lab QC
            records.
          </p>

          <div className="grid gap-3 pt-2">
            <div className="flex items-start gap-3 rounded-2xl border border-zinc-800/80 bg-zinc-900/60 p-3.5">
              <ScanLine className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
              <div>
                <div className="text-xs font-semibold text-white">
                  Instant Barcode &amp; QR Capture
                </div>
                <div className="text-xs text-zinc-400">
                  Browser camera, USB scanner, or uploaded sticker decoding.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-2xl border border-zinc-800/80 bg-zinc-900/60 p-3.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div>
                <div className="text-xs font-semibold text-white">
                  Lab Batch QC &amp; 45-Day Shelf Life
                </div>
                <div className="text-xs text-zinc-400">
                  Real-time CaO purity gating and FIFO dispatch warnings.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-2xl border border-zinc-800/80 bg-zinc-900/60 p-3.5">
              <Truck className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
              <div>
                <div className="text-xs font-semibold text-white">
                  PO Fulfillment &amp; Gate Dispatch Re-QC
                </div>
                <div className="text-xs text-zinc-400">
                  Weighbridge reconciliation and automatic Re-QC routing.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="text-xs text-zinc-500">
          Authorized Plant, Lab &amp; Dispatch Operators Only
        </div>
      </section>

      {/* Right Sign-In Column */}
      <section className="flex items-center justify-center px-4 py-12">
        <Suspense
          fallback={
            <div className="h-96 w-full max-w-md animate-pulse rounded-3xl border border-zinc-200 bg-white p-8" />
          }
        >
          <LoginForm showDemoCredentials={showDemoCredentials} />
        </Suspense>
      </section>
    </main>
  );
}
