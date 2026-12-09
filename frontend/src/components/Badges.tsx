import { CheckCircle2, Compass, ShieldCheck, Sparkles } from "lucide-react";

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 shadow-lg shadow-blue-950/50 ring-1 ring-white/15">
        <Compass className="h-5 w-5 text-white" />
      </div>
      {!compact && (
        <div>
          <div className="flex items-center gap-1.5">
            <span className="text-base font-bold tracking-tight text-white">FINDR</span>
            <span className="rounded bg-blue-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-300 ring-1 ring-blue-400/25">
              AI
            </span>
          </div>
          <p className="text-[11px] text-slate-400">The Lost &amp; Found Detective</p>
        </div>
      )}
    </div>
  );
}

export function AuroraVerifiedBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/30">
      <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
      Aurora Verified
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    OPEN: "bg-slate-800 text-slate-200 ring-slate-700",
    PROCESSING: "bg-blue-500/15 text-blue-300 ring-blue-500/30",
    POTENTIAL_MATCH: "bg-violet-500/15 text-violet-300 ring-violet-500/30",
    CANDIDATE: "bg-violet-500/15 text-violet-300 ring-violet-500/30",
    VERIFICATION_PENDING: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
    VERIFIED: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
    PASSED: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
    HANDOVER_PENDING: "bg-cyan-500/15 text-cyan-300 ring-cyan-500/30",
    HANDOVER_PROPOSED: "bg-cyan-500/15 text-cyan-300 ring-cyan-500/30",
    HANDOVER_CONFIRMED: "bg-teal-500/15 text-teal-300 ring-teal-500/30",
    RECOVERED: "bg-emerald-600/20 text-emerald-200 ring-emerald-400/40",
    COMPLETED: "bg-emerald-600/20 text-emerald-200 ring-emerald-400/40",
    FAILED: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
    SUSPENDED: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
    REVOKED: "bg-rose-600/20 text-rose-200 ring-rose-500/40",
    ADMIN_REVIEW: "bg-amber-500/20 text-amber-200 ring-amber-400/40",
    FALLBACK: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
    ACTIVE: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
    HIGH: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
    MEDIUM: "bg-blue-500/15 text-blue-300 ring-blue-500/30",
    LOW: "bg-slate-700/60 text-slate-300 ring-slate-600",
  };

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ring-1 ${
        styles[status] || "bg-slate-800 text-slate-300 ring-slate-700"
      }`}
    >
      {status === "RECOVERED" && <CheckCircle2 className="h-3 w-3" />}
      {status === "POTENTIAL_MATCH" && <Sparkles className="h-3 w-3" />}
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function MapDataBadge({ status }: { status: "verified" | "pending" | "demonstration_only" }) {
  if (status === "verified") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-500/30">
        Verified Campus Data
      </span>
    );
  }
  if (status === "pending") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300 ring-1 ring-amber-500/30">
        Pending Verification
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-violet-500/15 px-2 py-0.5 text-[11px] font-medium text-violet-300 ring-1 ring-violet-500/30">
      Demonstration Only
    </span>
  );
}
