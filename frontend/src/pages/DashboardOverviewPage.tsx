import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowUpRight,
  Bell,
  Bot,
  CheckCircle2,
  Compass,
  FileSearch,
  MapPin,
  PackageCheck,
  SearchCheck,
  ShieldCheck,
} from "lucide-react";
import { AuroraVerifiedBadge, StatusBadge } from "../components/Badges";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../services/api";

interface DashboardResponse {
  stats: {
    personalLost: number;
    personalFound: number;
    activeMatches: number;
    recoveredBelongings: number;
    pendingVerifications: number;
  };
  recentNotifications: Array<{
    id: string;
    title: string;
    message: string;
    action_url: string | null;
    read_at: string | null;
    created_at: string;
  }>;
  recommendedMatches: Array<{
    id: string;
    overall_score: number;
    confidence_tier: string;
    match_status: string;
    is_demo: number;
    lost_title: string;
    found_title: string;
    found_area: string | null;
  }>;
  recentActivities: Array<{
    id: string;
    agent_name: string;
    action: string;
    execution_status: string;
    created_at: string;
  }>;
  providers: {
    storageBackend: string;
    geminiConfigured: boolean;
    supabaseConfigured: boolean;
    smtpConfigured: boolean;
  };
}

export function DashboardOverviewPage() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<DashboardResponse>("/dashboard/stats")
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-28 animate-pulse rounded-2xl bg-slate-900/70" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-900/70" />
          ))}
        </div>
      </div>
    );
  }

  const stats = data?.stats;

  const cards = [
    { label: "Personal Lost Reports", value: stats?.personalLost ?? 0, icon: SearchCheck, color: "text-blue-400" },
    { label: "Personal Found Reports", value: stats?.personalFound ?? 0, icon: Compass, color: "text-violet-400" },
    { label: "Active AI Matches", value: stats?.activeMatches ?? 0, icon: FileSearch, color: "text-indigo-400" },
    { label: "Pending Verification", value: stats?.pendingVerifications ?? 0, icon: ShieldCheck, color: "text-amber-400" },
    { label: "Recovered Belongings", value: stats?.recoveredBelongings ?? 0, icon: PackageCheck, color: "text-emerald-400" },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="glass-card flex flex-col justify-between gap-4 rounded-2xl p-6 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-white">Welcome back, {user?.fullName}</h1>
            {user?.auroraVerified && <AuroraVerifiedBadge />}
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Aurora University, Bhongir Campus • Autonomous 6-Agent Investigation Console
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            to="/report-lost"
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
          >
            <SearchCheck className="h-4 w-4" />
            Quick Report Lost
          </Link>
          <Link
            to="/report-found"
            className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500"
          >
            <Compass className="h-4 w-4" />
            Quick Report Found
          </Link>
        </div>
      </div>

      {/* Honest Provider Status Pill */}
      {data?.providers && !data.providers.geminiConfigured && (
        <div className="flex items-center justify-between rounded-xl border border-amber-500/25 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200">
          <span>
            <strong>AI Notice:</strong> GEMINI_API_KEY is not set in backend <code className="text-amber-100">.env</code>.
            Vision &amp; Description agents are running honest local pixel + semantic lexical fallbacks.
          </span>
          <span className="font-mono text-[11px] uppercase text-amber-300">
            DB: {data.providers.storageBackend}
          </span>
        </div>
      )}

      {/* Real Database Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="glass-card rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">{c.label}</span>
                <Icon className={`h-4 w-4 ${c.color}`} />
              </div>
              <p className="mt-3 text-3xl font-bold text-white">{c.value}</p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Recommended Potential Matches */}
        <div className="glass-card rounded-2xl p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <FileSearch className="h-4 w-4 text-blue-400" />
              Recommended Potential Matches
            </h2>
            <Link to="/matches" className="text-xs font-medium text-blue-400 hover:text-blue-300">
              View all matches →
            </Link>
          </div>

          {!data?.recommendedMatches.length ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center">
              <p className="text-sm text-slate-400">No active potential matches for your personal reports yet.</p>
              <p className="mt-1 text-xs text-slate-500">
                Submit a lost or found item report, or browse all active reports on the shared Campus Board.
              </p>
              <Link
                to="/my-reports"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600/20 px-3.5 py-1.5 text-xs font-semibold text-blue-300 ring-1 ring-blue-500/30 hover:bg-blue-600/30"
              >
                Browse Campus Reports Board →
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {data.recommendedMatches.map((m) => (
                <Link
                  key={m.id}
                  to={`/matches/${m.id}`}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/60 p-4 transition hover:border-blue-500/40 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-white">
                        {m.lost_title} ↔ {m.found_title}
                      </span>
                      {Boolean(m.is_demo) && (
                        <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-violet-300">
                          DEMO
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Found near: {m.found_area || "Campus location"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="text-sm font-bold text-blue-300">{Math.round(m.overall_score)}%</p>
                      <p className="text-[10px] text-slate-500">Rank Score</p>
                    </div>
                    <StatusBadge status={m.confidence_tier} />
                    <ArrowUpRight className="h-4 w-4 text-slate-500" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Map Shortcuts & Recent Notifications */}
        <div className="space-y-6">
          <div className="glass-card rounded-2xl p-5">
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <MapPin className="h-4 w-4 text-emerald-400" />
              Campus Map Shortcuts
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Navigate Aurora Bhongir campus or scan an indoor QR checkpoint.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Link
                to="/campus-map"
                className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 text-xs font-medium text-slate-200 hover:border-blue-500/40"
              >
                Live Campus Map
              </Link>
              <Link
                to="/recovery"
                className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 text-xs font-medium text-slate-200 hover:border-emerald-500/40"
              >
                Recovery Tracker
              </Link>
            </div>
          </div>

          <div className="glass-card rounded-2xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <Bell className="h-4 w-4 text-amber-400" />
                Recent Notifications
              </h2>
              <Link to="/notifications" className="text-xs text-blue-400">
                All
              </Link>
            </div>
            {!data?.recentNotifications.length ? (
              <p className="text-xs text-slate-500">No notifications yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data.recentNotifications.map((n) => (
                  <Link
                    key={n.id}
                    to={n.action_url || "/notifications"}
                    className="block rounded-xl border border-slate-800/70 bg-slate-950/60 p-3 text-xs hover:border-slate-700"
                  >
                    <p className="font-semibold text-slate-200">{n.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-slate-400">{n.message}</p>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Multi-Agent Activity */}
      <div className="glass-card rounded-2xl p-5">
        <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-white">
          <Bot className="h-4 w-4 text-violet-400" />
          Autonomous Agent Execution Log
        </h2>
        {!data?.recentActivities.length ? (
          <p className="text-xs text-slate-500">No recent agent actions recorded.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.recentActivities.map((act) => (
              <div
                key={act.id}
                className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-950/50 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2">
                  <Activity className="h-3.5 w-3.5 text-blue-400" />
                  <div>
                    <p className="font-mono text-[11px] font-semibold text-slate-200">{act.agent_name}</p>
                    <p className="text-[11px] text-slate-400">{act.action}</p>
                  </div>
                </div>
                <CheckCircle2
                  className={`h-4 w-4 ${
                    act.execution_status === "SUCCEEDED"
                      ? "text-emerald-400"
                      : act.execution_status === "FAILED"
                        ? "text-rose-400"
                        : "text-amber-400"
                  }`}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
