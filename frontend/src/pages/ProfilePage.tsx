import { ShieldCheck, UserCircle2 } from "lucide-react";
import { AuroraVerifiedBadge, StatusBadge } from "../components/Badges";
import { useAuth } from "../context/AuthContext";

export function ProfilePage() {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="glass-card rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600/20 text-blue-400 ring-1 ring-blue-500/30">
              <UserCircle2 className="h-8 w-8" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">{user.fullName}</h1>
              <p className="text-sm text-slate-400">
                {user.institutionalEmail || `${user.userCategory || "STUDENT"} Account • Aurora Bhongir`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {user.auroraVerified && <AuroraVerifiedBadge />}
            {user.userCategory && user.userCategory !== "STUDENT" && (
              <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-xs font-semibold text-violet-300 ring-1 ring-violet-500/30">
                {user.userCategory}
              </span>
            )}
            <StatusBadge status={user.accountStatus} />
          </div>
        </div>

        <div className="mt-6 grid gap-4 border-t border-slate-800/80 pt-6 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-950/60 p-4">
            <p className="text-xs text-slate-400">Campus Category / Role</p>
            <p className="mt-1 font-semibold text-white">
              {user.role === "ADMIN" ? `${user.userCategory || "STAFF"} (ADMIN)` : user.userCategory || "STUDENT"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-950/60 p-4">
            <p className="text-xs text-slate-400">Campus Access ID</p>
            <p className="mt-1 font-mono font-semibold text-blue-300">
              {user.accessCode || "Aurora Registry Linked"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-950/60 p-4">
            <p className="text-xs text-slate-400">Department &amp; Batch</p>
            <p className="mt-1 font-semibold text-white">
              {user.department || "Aurora Bhongir"} {user.batchYear ? `(${user.batchYear})` : ""}
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-start gap-3 rounded-xl border border-emerald-500/20 bg-emerald-950/20 p-4 text-xs text-emerald-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <span>
            Privacy Protection Active: Your university registration number and live GPS coordinates are never
            exposed publicly to other users.
          </span>
        </div>
      </div>
    </div>
  );
}
