import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { StatusBadge } from "../components/Badges";
import { apiRequest } from "../services/api";
import type { MatchRecord } from "../types";

export function VerificationCentrePage() {
  const { matchId } = useParams();
  const navigate = useNavigate();

  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState(matchId || "");
  const [session, setSession] = useState<{
    id: string;
    promptQuestion: string;
    status: string;
    attemptCount: number;
    maxAttempts: number;
    cooldownUntil?: string | null;
  } | null>(null);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadMatches = async () => {
    const res = await apiRequest<{ matches: MatchRecord[] }>("/matches");
    const ownerMatches = res.matches.filter((m) => m.viewerRoleInMatch === "OWNER");
    setMatches(ownerMatches);
    if (!selectedMatchId && ownerMatches[0]) {
      setSelectedMatchId(ownerMatches[0].id);
    }
  };

  useEffect(() => {
    void loadMatches();
  }, []);

  useEffect(() => {
    if (!selectedMatchId) return;
    setError(null);
    setFeedback(null);
    apiRequest<{
      verificationSession: {
        id: string;
        prompt_question: string;
        status: string;
        attempt_count: number;
        max_attempts: number;
        cooldown_until?: string | null;
      } | null;
    }>(`/matches/${selectedMatchId}`)
      .then((res) => {
        if (res.verificationSession) {
          setSession({
            id: res.verificationSession.id,
            promptQuestion: res.verificationSession.prompt_question,
            status: res.verificationSession.status,
            attemptCount: res.verificationSession.attempt_count,
            maxAttempts: res.verificationSession.max_attempts,
            cooldownUntil: res.verificationSession.cooldown_until,
          });
        } else {
          setSession(null);
        }
      })
      .catch(() => {});
  }, [selectedMatchId]);

  const handleStart = async () => {
    if (!selectedMatchId) return;
    setError(null);
    try {
      const res = await apiRequest<{
        session: {
          id: string;
          promptQuestion: string;
          status: string;
          attemptCount: number;
          maxAttempts: number;
        };
      }>(`/matches/${selectedMatchId}/verification/start`, { method: "POST" });
      setSession(res.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start verification.");
    }
  };

  const handleSubmitAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMatchId) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);

    try {
      const res = await apiRequest<{ verified: boolean; status: string; message: string }>(
        `/matches/${selectedMatchId}/verification/answer`,
        {
          method: "POST",
          body: JSON.stringify({ answer }),
        }
      );
      setFeedback(res.message);
      setSession((prev) => (prev ? { ...prev, status: res.status } : prev));
      setAnswer("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification check failed.");
      // Refresh session to reflect incremented attempt count
      const refreshed = await apiRequest<{
        verificationSession: {
          id: string;
          prompt_question: string;
          status: string;
          attempt_count: number;
          max_attempts: number;
          cooldown_until?: string | null;
        } | null;
      }>(`/matches/${selectedMatchId}`);
      if (refreshed.verificationSession) {
        setSession({
          id: refreshed.verificationSession.id,
          promptQuestion: refreshed.verificationSession.prompt_question,
          status: refreshed.verificationSession.status,
          attemptCount: refreshed.verificationSession.attempt_count,
          maxAttempts: refreshed.verificationSession.max_attempts,
          cooldownUntil: refreshed.verificationSession.cooldown_until,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Ownership Verification Centre</h1>
        <p className="text-sm text-slate-400">
          Private verification answers are compared securely on the backend against salted hashes.
        </p>
      </div>

      {matches.length === 0 ? (
        <div className="glass-card rounded-2xl p-8 text-center text-sm text-slate-400">
          You have no lost-item matches awaiting ownership verification.
        </div>
      ) : (
        <>
          <div className="glass-card rounded-2xl p-5">
            <label className="mb-2 block text-xs font-medium text-slate-300">Select Match to Verify</label>
            <select
              value={selectedMatchId}
              onChange={(e) => setSelectedMatchId(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
            >
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.lostItem.title} ↔ {m.foundItem.title} ({Math.round(m.overallScore)}% • {m.matchStatus})
                </option>
              ))}
            </select>
          </div>

          <div className="glass-card rounded-2xl p-6">
            {!session ? (
              <div className="space-y-4 text-center">
                <Lock className="mx-auto h-9 w-9 text-blue-400" />
                <p className="text-sm text-slate-300">
                  Start an ownership verification session to answer your private security prompt.
                </p>
                <button
                  type="button"
                  onClick={handleStart}
                  className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
                >
                  Start Verification Session
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-blue-400" />
                    <span className="text-sm font-semibold text-white">Security Challenge</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-slate-400">
                      Attempts: {session.attemptCount}/{session.maxAttempts}
                    </span>
                    <StatusBadge status={session.status} />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                  <p className="text-xs uppercase tracking-wider text-slate-400">Private Question</p>
                  <p className="mt-1 text-base font-semibold text-white">{session.promptQuestion}</p>
                </div>

                {feedback && (
                  <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-950/40 p-4 text-xs text-emerald-200">
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      {feedback}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate("/recovery")}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                    >
                      Go to Recovery →
                    </button>
                  </div>
                )}

                {error && (
                  <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-950/40 p-3.5 text-xs text-rose-200">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" />
                    <span>{error}</span>
                  </div>
                )}

                {session.status === "PASSED" || session.status === "ADMIN_APPROVED" ? (
                  <div className="flex justify-end">
                    <Link
                      to="/recovery"
                      className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
                    >
                      Proceed to Handover Coordination →
                    </Link>
                  </div>
                ) : session.status === "ADMIN_REVIEW" ? (
                  <p className="text-xs text-amber-300">
                    Maximum attempts reached. Escalated to Aurora Campus Administrator review.
                  </p>
                ) : (
                  <form onSubmit={handleSubmitAnswer} className="space-y-3">
                    <input
                      type="text"
                      required
                      value={answer}
                      onChange={(e) => setAnswer(e.target.value)}
                      placeholder="Enter your private verification answer..."
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white"
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                    >
                      {submitting ? "Checking Secure Hash..." : "Verify Ownership"}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
