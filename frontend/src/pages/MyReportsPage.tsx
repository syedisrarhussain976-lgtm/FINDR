import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw, Trash2 } from "lucide-react";
import { StatusBadge } from "../components/Badges";
import { useAuth } from "../context/AuthContext";
import { apiRequest, resolveMediaUrl } from "../services/api";
import type { ItemReport } from "../types";

export function MyReportsPage() {
  const { user } = useAuth();
  const [reports, setReports] = useState<ItemReport[]>([]);
  const [scope, setScope] = useState<"ALL_CAMPUS" | "MINE">("ALL_CAMPUS");
  const [filterType, setFilterType] = useState<"ALL" | "LOST" | "FOUND">("ALL");
  const [loading, setLoading] = useState(true);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [editingReport, setEditingReport] = useState<ItemReport | null>(null);
  const [editObjectType, setEditObjectType] = useState("");
  const [editColour, setEditColour] = useState("");
  const [editBrand, setEditBrand] = useState("");

  const loadReports = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (scope === "MINE") params.set("mine", "true");
      if (filterType !== "ALL") params.set("reportType", filterType);
      const qs = params.toString() ? `?${params.toString()}` : "";
      const res = await apiRequest<{ reports: ItemReport[] }>(`/reports${qs}`);
      setReports(res.reports);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReports();
  }, [filterType, scope]);

  const handleRetryAi = async (id: string) => {
    setRetryingId(id);
    try {
      await apiRequest(`/reports/${id}/retry-ai`, { method: "POST" });
      await loadReports();
    } finally {
      setRetryingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    await apiRequest(`/reports/${id}`, { method: "DELETE" });
    setReports((prev) => prev.filter((r) => r.id !== id));
  };

  const openAiCorrection = (r: ItemReport) => {
    setEditingReport(r);
    setEditObjectType(r.aiAnalysis?.object_type || r.title);
    setEditColour(r.aiAnalysis?.primary_colour || r.primaryColour);
    setEditBrand(r.aiAnalysis?.brand || r.brand || "Unknown");
  };

  const saveAiCorrection = async () => {
    if (!editingReport) return;
    await apiRequest(`/reports/${editingReport.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        aiAnalysisOverride: {
          category: editingReport.aiAnalysis?.category || editingReport.category,
          object_type: editObjectType,
          primary_colour: editColour,
          secondary_colour: editingReport.aiAnalysis?.secondary_colour || "Unknown",
          brand: editBrand,
          material: editingReport.aiAnalysis?.material || "Unknown",
          shape: editingReport.aiAnalysis?.shape || "Unknown",
          distinctive_features: editingReport.aiAnalysis?.distinctive_features || [],
        },
      }),
    });
    setEditingReport(null);
    await loadReports();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Campus Reports &amp; My Submissions</h1>
          <p className="text-sm text-slate-400">
            Browse all active Aurora campus Lost &amp; Found reports or manage your personal submissions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-slate-900 p-0.5 ring-1 ring-slate-800">
            <button
              type="button"
              onClick={() => setScope("ALL_CAMPUS")}
              className={`rounded-md px-3 py-1 text-xs font-semibold ${
                scope === "ALL_CAMPUS" ? "bg-violet-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              Campus Board
            </button>
            <button
              type="button"
              onClick={() => setScope("MINE")}
              className={`rounded-md px-3 py-1 text-xs font-semibold ${
                scope === "MINE" ? "bg-violet-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              My Reports
            </button>
          </div>
          {(["ALL", "LOST", "FOUND"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilterType(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                filterType === t ? "bg-blue-600 text-white" : "bg-slate-900 text-slate-400 hover:text-white"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="h-40 animate-pulse rounded-2xl bg-slate-900/60" />
      ) : reports.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center text-sm text-slate-400">
          {filterType === "ALL"
            ? `No reports found in ${scope === "MINE" ? "your submissions" : "the campus board"} yet.`
            : `No ${filterType.toLowerCase()} reports found in ${scope === "MINE" ? "your submissions" : "the campus board"} yet.`}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {reports.map((r) => {
            const canManage = r.userId === user?.id || user?.role === "ADMIN";
            return (
            <div key={r.id} className="glass-card flex flex-col justify-between rounded-2xl p-5">
              <div className="flex gap-4">
                {r.imagePath ? (
                  <img
                    src={resolveMediaUrl(r.imagePath)}
                    alt={r.title}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = "none";
                    }}
                    className="h-24 w-24 shrink-0 rounded-xl border border-slate-800 object-cover"
                  />
                ) : (
                  <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl border border-slate-800 bg-slate-950 text-xs text-slate-500">
                    No photo
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                        r.reportType === "LOST" ? "bg-blue-500/20 text-blue-300" : "bg-violet-500/20 text-violet-300"
                      }`}
                    >
                      {r.reportType}
                    </span>
                    <StatusBadge status={r.status} />
                    {r.isDemo && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                        DEMO
                      </span>
                    )}
                  </div>
                  <h2 className="mt-2 truncate text-base font-semibold text-white">{r.title}</h2>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-400">{r.description}</p>
                  <p className="mt-2 text-[11px] text-slate-500">
                    {r.areaLabel || "Campus Pin"} • AI: {r.aiStatus}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
                {canManage ? (
                  <>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleRetryAi(r.id)}
                        disabled={retryingId === r.id}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
                      >
                        <RefreshCw className={`h-3 w-3 ${retryingId === r.id ? "animate-spin" : ""}`} />
                        Re-run AI
                      </button>
                      <button
                        type="button"
                        onClick={() => openAiCorrection(r)}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-blue-300 hover:border-blue-500/40"
                      >
                        Correct AI Attributes
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDelete(r.id)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-rose-400 hover:bg-rose-950/50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </>
                ) : (
                  <div className="flex w-full items-center justify-between text-xs">
                    <span className="text-slate-400">Campus Board Listing (Private details protected)</span>
                    <Link
                      to={r.reportType === "LOST" ? "/report-found" : "/report-lost"}
                      className="rounded-lg bg-blue-600/20 px-2.5 py-1 font-semibold text-blue-300 hover:bg-blue-600/30"
                    >
                      {r.reportType === "LOST" ? "I Found This" : "Claim / Report Lost"}
                    </Link>
                  </div>
                )}
              </div>
            </div>
            );
          })}
        </div>
      )}

      {editingReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="glass-card w-full max-w-md rounded-2xl p-6">
            <h3 className="text-lg font-bold text-white">Correct AI Extracted Attributes</h3>
            <p className="mt-1 text-xs text-slate-400">
              Updates structured Vision Agent attributes and refreshes matches.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs text-slate-300">Object Type</label>
                <input
                  value={editObjectType}
                  onChange={(e) => setEditObjectType(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">Primary Colour</label>
                <input
                  value={editColour}
                  onChange={(e) => setEditColour(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">Brand</label>
                <input
                  value={editBrand}
                  onChange={(e) => setEditBrand(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingReport(null)}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveAiCorrection}
                className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white"
              >
                Save &amp; Re-match
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
