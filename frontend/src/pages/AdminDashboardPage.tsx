import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Map, RotateCcw, ShieldAlert, Users } from "lucide-react";
import { StatusBadge } from "../components/Badges";
import { apiRequest } from "../services/api";

interface AdminAnalytics {
  totalReports: number;
  lostReports: number;
  foundReports: number;
  totalMatches: number;
  recovered: number;
  activeStudents: number;
  pendingReview: number;
}

interface EscalatedVerification {
  id: string;
  match_id: string;
  owner_name: string;
  prompt_question: string;
  status: string;
  attempt_count: number;
  lost_title: string;
  found_title: string;
}

interface AuditLog {
  id: string;
  event_type: string;
  target_type: string | null;
  target_id: string | null;
  created_at: string;
}

export function AdminDashboardPage() {
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [verifications, setVerifications] = useState<EscalatedVerification[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = async () => {
    const [a, v, l] = await Promise.all([
      apiRequest<{ analytics: AdminAnalytics }>("/admin/analytics"),
      apiRequest<{ verifications: EscalatedVerification[] }>("/admin/verifications"),
      apiRequest<{ logs: AuditLog[] }>("/admin/audit-logs"),
    ]);
    setAnalytics(a.analytics);
    setVerifications(v.verifications);
    setLogs(l.logs);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleResolve = async (id: string, decision: "ADMIN_APPROVED" | "ADMIN_REJECTED") => {
    await apiRequest(`/admin/verifications/${id}/resolve`, {
      method: "POST",
      body: JSON.stringify({ decision }),
    });
    setNotice(`Verification case resolved as ${decision}.`);
    await loadAll();
  };

  const handleDemoReset = async () => {
    await apiRequest("/admin/demo/reset", { method: "POST" });
    setNotice("Demonstration dataset reset and re-investigated by 6-agent orchestrator.");
    await loadAll();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Campus Administrator Console</h1>
          <p className="text-sm text-slate-400">
            Manage Aurora student eligibility, campus map verification, escalated claims, and audit logs.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/admin/registry"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
          >
            <Users className="h-4 w-4" />
            Student Registry
          </Link>
          <Link
            to="/admin/map-editor"
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500"
          >
            <Map className="h-4 w-4" />
            Campus Map Editor
          </Link>
          <button
            type="button"
            onClick={handleDemoReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-950/40 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-900/50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo Data
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/35 px-4 py-2.5 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      {analytics && (
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Total Reports", val: analytics.totalReports },
            { label: "Lost / Found", val: `${analytics.lostReports}/${analytics.foundReports}` },
            { label: "AI Matches", val: analytics.totalMatches },
            { label: "Recovered", val: analytics.recovered },
            { label: "Active Students", val: analytics.activeStudents },
            { label: "Pending Review", val: analytics.pendingReview },
          ].map((item) => (
            <div key={item.label} className="glass-card rounded-2xl p-4">
              <p className="text-xs text-slate-400">{item.label}</p>
              <p className="mt-2 text-2xl font-bold text-white">{item.val}</p>
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Escalated Verification Queue */}
        <div className="glass-card rounded-2xl p-5">
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-white">
            <ShieldAlert className="h-4 w-4 text-amber-400" />
            Verification Sessions &amp; Escalations
          </h2>
          {verifications.length === 0 ? (
            <p className="text-xs text-slate-500">No verification sessions recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {verifications.map((v) => (
                <div key={v.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">
                      {v.owner_name} — {v.lost_title}
                    </span>
                    <StatusBadge status={v.status} />
                  </div>
                  <p className="mt-1 text-slate-400">Prompt: {v.prompt_question}</p>
                  {v.status === "ADMIN_REVIEW" && (
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleResolve(v.id, "ADMIN_APPROVED")}
                        className="rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white"
                      >
                        Approve Claim
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResolve(v.id, "ADMIN_REJECTED")}
                        className="rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white"
                      >
                        Reject Claim
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Security Audit Logs */}
        <div className="glass-card rounded-2xl p-5">
          <h2 className="mb-3 text-base font-semibold text-white">Security Audit Logs</h2>
          <div className="max-h-96 space-y-2 overflow-y-auto pr-1 text-xs">
            {logs.map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between rounded-lg bg-slate-950/60 px-3 py-2"
              >
                <span className="font-mono text-slate-300">{log.event_type}</span>
                <span className="text-[10px] text-slate-500">{log.created_at}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
