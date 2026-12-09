import React, { useEffect, useState } from "react";
import { Upload, UserCheck } from "lucide-react";
import { StatusBadge } from "../components/Badges";
import { apiRequest } from "../services/api";

interface RegistryStudent {
  id: string;
  registration_number_masked: string;
  full_name_official: string;
  institutional_email: string | null;
  department: string | null;
  batch_year: number | null;
  eligibility_status: string;
  account_status: string;
  verification_status: string;
}

export function AdminRegistryPage() {
  const [students, setStudents] = useState<RegistryStudent[]>([]);
  const [csvText, setCsvText] = useState(
    "registration_number,full_name,institutional_email,department,batch_year,eligibility_status\n252U1R1401,Ananya Deshmukh,252u1r1401@aurora.edu.in,CSE,2025,ELIGIBLE"
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRegistry = async () => {
    try {
      const res = await apiRequest<{ students: RegistryStudent[] }>("/admin/student-registry");
      setStudents(res.students);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load registry.");
    }
  };

  useEffect(() => {
    void loadRegistry();
  }, []);

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest<{ imported: number; skipped: number }>("/admin/student-registry/import", {
        method: "POST",
        body: JSON.stringify({ csvText }),
      });
      setNotice(`Imported ${res.imported} student(s), skipped ${res.skipped}.`);
      await loadRegistry();
    } catch (err) {
      setError(err instanceof Error ? err.message : "CSV import failed.");
    }
  };

  const handleStatusChange = async (id: string, status: string) => {
    setError(null);
    try {
      await apiRequest(`/admin/students/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice(`Student status updated to ${status}.`);
      await loadRegistry();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status update failed.");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Student Registry Management</h1>
        <p className="text-sm text-slate-400">
          Import official Aurora University student CSVs, approve pending accounts, or suspend/revoke access.
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/35 px-4 py-2.5 text-xs text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      <form onSubmit={handleImport} className="glass-card space-y-3 rounded-2xl p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Upload className="h-4 w-4 text-blue-400" />
            Import Official Student Registry CSV
          </h2>
          <span className="text-[11px] text-slate-400">Registration numbers are HMAC-hashed &amp; masked</span>
        </div>
        <textarea
          rows={4}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-200"
        />
        <button
          type="submit"
          className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
        >
          Import CSV Records
        </button>
      </form>

      <div className="glass-card overflow-x-auto rounded-2xl p-5">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-white">
          <UserCheck className="h-4 w-4 text-emerald-400" />
          Protected Student Registry ({students.length})
        </h2>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 text-slate-400">
            <tr>
              <th className="py-2 pr-4">Masked ID</th>
              <th className="py-2 pr-4">Official Name</th>
              <th className="py-2 pr-4">Dept</th>
              <th className="py-2 pr-4">Verification</th>
              <th className="py-2 pr-4">Account Status</th>
              <th className="py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {students.map((s) => (
              <tr key={s.id}>
                <td className="py-3 pr-4 font-mono text-slate-300">{s.registration_number_masked}</td>
                <td className="py-3 pr-4 font-medium text-white">{s.full_name_official}</td>
                <td className="py-3 pr-4 text-slate-400">{s.department || "-"}</td>
                <td className="py-3 pr-4 text-slate-300">{s.verification_status}</td>
                <td className="py-3 pr-4">
                  <StatusBadge status={s.account_status} />
                </td>
                <td className="flex flex-wrap gap-1.5 py-3">
                  <button
                    type="button"
                    onClick={() => handleStatusChange(s.id, "ACTIVE")}
                    className="rounded bg-emerald-600/20 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-600/30"
                  >
                    Activate
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStatusChange(s.id, "SUSPENDED")}
                    className="rounded bg-amber-600/20 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-600/30"
                  >
                    Suspend
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStatusChange(s.id, "REVOKED")}
                    className="rounded bg-rose-600/20 px-2 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-600/30"
                  >
                    Revoke
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
