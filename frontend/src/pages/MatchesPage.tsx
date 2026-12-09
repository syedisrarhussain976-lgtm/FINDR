import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Sparkles } from "lucide-react";
import { StatusBadge } from "../components/Badges";
import { apiRequest, resolveMediaUrl } from "../services/api";
import type { MatchRecord } from "../types";

export function MatchesPage() {
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [tierFilter, setTierFilter] = useState<"ALL" | "HIGH" | "MEDIUM" | "LOW">("ALL");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<{ matches: MatchRecord[] }>("/matches")
      .then((res) => setMatches(res.matches))
      .finally(() => setLoading(false));
  }, []);

  const filtered = matches.filter((m) => tierFilter === "ALL" || m.confidenceTier === tierFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">AI Potential Matches</h1>
          <p className="text-sm text-slate-400">
            Candidate pairs ranked across Visual (35%), Semantic Description (30%), Location (20%), and Time (15%).
          </p>
        </div>

        <div className="flex gap-2">
          {(["ALL", "HIGH", "MEDIUM", "LOW"] as const).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setTierFilter(tier)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                tierFilter === tier ? "bg-blue-600 text-white" : "bg-slate-900 text-slate-400 hover:text-white"
              }`}
            >
              {tier}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="h-44 animate-pulse rounded-2xl bg-slate-900/60" />
      ) : filtered.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-slate-500" />
          <p className="mt-3 text-sm text-slate-300">No candidate matches found in this tier.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((m) => (
            <div key={m.id} className="glass-card rounded-2xl p-5">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div className="flex items-start gap-4">
                  {m.lostItem.imagePath && (
                    <img
                      src={resolveMediaUrl(m.lostItem.imagePath)}
                      alt={m.lostItem.title}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = "none";
                      }}
                      className="hidden h-16 w-16 shrink-0 rounded-xl border border-slate-800 object-cover sm:block"
                    />
                  )}
                  <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={m.confidenceTier} />
                    <StatusBadge status={m.matchStatus} />
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                      Your Role: {m.viewerRoleInMatch}
                    </span>
                    {m.isDemo && (
                      <span className="rounded bg-violet-500/20 px-2 py-0.5 text-[10px] font-semibold text-violet-300">
                        DEMO DATA
                      </span>
                    )}
                  </div>
                  <h2 className="text-lg font-bold text-white">
                    {m.lostItem.title} ↔ {m.foundItem.title}
                  </h2>
                  <p className="text-xs text-slate-400">{m.evidenceExplanation?.summary}</p>
                  </div>
                </div>

                <div className="flex items-center gap-5">
                  <div className="grid grid-cols-4 gap-2 text-center text-[11px]">
                    <div className="rounded-lg bg-slate-950/70 px-2.5 py-1.5">
                      <p className="text-slate-400">Vis</p>
                      <p className="font-mono font-bold text-white">{Math.round(m.visualScore)}</p>
                    </div>
                    <div className="rounded-lg bg-slate-950/70 px-2.5 py-1.5">
                      <p className="text-slate-400">Desc</p>
                      <p className="font-mono font-bold text-white">{Math.round(m.descriptionScore)}</p>
                    </div>
                    <div className="rounded-lg bg-slate-950/70 px-2.5 py-1.5">
                      <p className="text-slate-400">Loc</p>
                      <p className="font-mono font-bold text-white">{Math.round(m.locationScore)}</p>
                    </div>
                    <div className="rounded-lg bg-slate-950/70 px-2.5 py-1.5">
                      <p className="text-slate-400">Time</p>
                      <p className="font-mono font-bold text-white">{Math.round(m.timeScore)}</p>
                    </div>
                  </div>

                  <div className="text-right">
                    <p className="text-2xl font-extrabold text-blue-400">{Math.round(m.overallScore)}%</p>
                    <Link
                      to={`/matches/${m.id}`}
                      className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-blue-300 hover:text-blue-200"
                    >
                      Inspect Evidence
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
