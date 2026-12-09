import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Lock, ShieldCheck, Sparkles } from "lucide-react";
import { StatusBadge } from "../components/Badges";
import { apiRequest, resolveMediaUrl } from "../services/api";
import type { MatchRecord } from "../types";

interface MatchDetailResponse {
  match: MatchRecord;
  verificationSession: {
    id: string;
    prompt_question: string;
    status: string;
    attempt_count: number;
    max_attempts: number;
  } | null;
  handover: { id: string; status: string } | null;
  agentLogs: Array<{
    id: string;
    agent_name: string;
    action: string;
    execution_status: string;
    created_at: string;
  }>;
}

export function MatchDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<MatchDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<MatchDetailResponse>(`/matches/${id}`)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load match"))
      .finally(() => setLoading(false));
  }, [id]);

  const handleStartVerification = async () => {
    if (!id) return;
    setClaiming(true);
    setError(null);
    try {
      await apiRequest(`/matches/${id}/claim`, { method: "POST" });
      navigate(`/verification/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start verification");
    } finally {
      setClaiming(false);
    }
  };

  if (loading) return <div className="h-64 animate-pulse rounded-2xl bg-slate-900/60" />;
  if (!data) {
    return (
      <div className="glass-card rounded-2xl p-8 text-center text-sm text-rose-300">
        {error || "Match not found."}
      </div>
    );
  }

  const { match, verificationSession, agentLogs } = data;
  const exp = match.evidenceExplanation;
  const signals = [
    { label: "Visual Similarity", score: match.visualScore, meta: exp.signals_used.visual },
    { label: "Semantic Description", score: match.descriptionScore, meta: exp.signals_used.description },
    { label: "Campus Location", score: match.locationScore, meta: exp.signals_used.location },
    { label: "Timestamp Window", score: match.timeScore, meta: exp.signals_used.time },
  ];

  return (
    <div className="space-y-6">
      <div className="glass-card flex flex-col justify-between gap-4 rounded-2xl p-6 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={match.confidenceTier} />
            <StatusBadge status={match.matchStatus} />
            {match.isDemo && (
              <span className="rounded bg-violet-500/20 px-2 py-0.5 text-[10px] font-semibold text-violet-300">
                DEMO DATA
              </span>
            )}
          </div>
          <h1 className="mt-2 text-2xl font-bold text-white">
            {match.lostItem.title} ↔ {match.foundItem.title}
          </h1>
          <p className="mt-1 text-xs text-slate-400">{exp.summary}</p>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-3xl font-extrabold text-blue-400">{Math.round(match.overallScore)}%</p>
            <p className="text-[11px] text-slate-400">Overall Candidate Score</p>
          </div>
          {match.viewerRoleInMatch === "OWNER" &&
            !["VERIFIED", "HANDOVER_PROPOSED", "HANDOVER_CONFIRMED", "RECOVERED"].includes(match.matchStatus) && (
              <button
                type="button"
                onClick={handleStartVerification}
                disabled={claiming}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                {verificationSession ? "Continue Verification" : claiming ? "Starting..." : "Claim & Verify Ownership"}
              </button>
            )}
          {["VERIFIED", "HANDOVER_PROPOSED", "HANDOVER_CONFIRMED", "RECOVERED"].includes(match.matchStatus) && (
            <Link
              to="/recovery"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
            >
              <ShieldCheck className="h-4 w-4" />
              Coordinate Handover
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/40 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Disclaimer */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-2.5 text-xs text-slate-400">
        {exp.disclaimer}
      </div>

      {/* 4-Signal Breakdown */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {signals.map((sig) => (
          <div key={sig.label} className="glass-card rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">{sig.label}</span>
              <span className="font-mono text-slate-400">
                Weight {Math.round(sig.meta.effective_weight * 100)}%
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              {sig.meta.available ? `${Math.round(sig.score)}/100` : "N/A"}
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-500 to-violet-500"
                style={{ width: `${sig.meta.available ? Math.round(sig.score) : 0}%` }}
              />
            </div>
            <p className="mt-2 text-[11px] text-slate-400">{sig.meta.details}</p>
          </div>
        ))}
      </div>

      {/* Positive vs Conflicting Evidence */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="glass-card rounded-2xl p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            Supporting Evidence ({exp.positive_evidence.length})
          </h2>
          {exp.positive_evidence.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">No strong positive signals extracted.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-xs text-slate-300">
              {exp.positive_evidence.map((e, i) => (
                <li key={i} className="rounded-lg bg-emerald-950/25 px-3 py-2 ring-1 ring-emerald-500/20">
                  {e}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="glass-card rounded-2xl p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-300">
            <AlertTriangle className="h-4 w-4" />
            Conflicting Signals ({exp.conflicting_evidence.length})
          </h2>
          {exp.conflicting_evidence.length === 0 ? (
            <p className="mt-3 text-xs text-slate-400">No conflicting attributes detected between reports.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-xs text-amber-200">
              {exp.conflicting_evidence.map((c, i) => (
                <li key={i} className="rounded-lg bg-amber-950/30 px-3 py-2 ring-1 ring-amber-500/25">
                  {c}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Side-by-side Report Comparison */}
      <div className="grid gap-6 md:grid-cols-2">
        {[
          { label: "LOST REPORT", item: match.lostItem, accent: "border-blue-500/30" },
          { label: "FOUND REPORT", item: match.foundItem, accent: "border-violet-500/30" },
        ].map(({ label, item, accent }) => (
          <div key={label} className={`glass-card rounded-2xl border p-5 ${accent}`}>
            <span className="font-mono text-[11px] font-semibold text-slate-400">{label}</span>
            <h3 className="mt-1 text-lg font-bold text-white">{item.title}</h3>
            {item.imagePath && (
              <img
                src={resolveMediaUrl(item.imagePath)}
                alt={item.title}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = "none";
                }}
                className="mt-3 h-48 w-full rounded-xl border border-slate-800 object-cover"
              />
            )}
            <p className="mt-3 text-sm text-slate-300">{item.description}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-400">
              <div>Area: {item.areaLabel || "Campus"}</div>
              <div>Colour: {item.primaryColour}</div>
              <div>Brand: {item.brand || "Unknown"}</div>
              <div>Category: {item.category}</div>
            </div>
            {item.aiAnalysis && (
              <div className="mt-3 rounded-xl bg-slate-950/70 p-3 text-[11px] text-slate-300">
                <span className="flex items-center gap-1 font-semibold text-violet-300">
                  <Sparkles className="h-3 w-3" />
                  Vision JSON ({item.aiAnalysis.analysis_source})
                </span>
                <p className="mt-1 font-mono">
                  {item.aiAnalysis.object_type} • {item.aiAnalysis.primary_colour} • {item.aiAnalysis.material}
                </p>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Agent Trace */}
      {agentLogs.length > 0 && (
        <div className="glass-card rounded-2xl p-5">
          <h2 className="mb-3 text-sm font-semibold text-white">Multi-Agent Investigation Trace</h2>
          <div className="space-y-2 text-xs">
            {agentLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between rounded-lg bg-slate-950/60 px-3 py-2"
              >
                <span className="font-mono text-slate-300">
                  {log.agent_name} → {log.action}
                </span>
                <StatusBadge status={log.execution_status} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
