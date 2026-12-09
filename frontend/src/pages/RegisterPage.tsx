import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CheckCircle2, GraduationCap, ShieldAlert, UserCheck, Users } from "lucide-react";
import { BrandLogo } from "../components/Badges";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../services/api";
import type { UserCategory, UserProfile } from "../types";

const VISITOR_STAFF_CATEGORIES: Array<{ value: Exclude<UserCategory, "STUDENT">; label: string }> = [
  { value: "VISITOR", label: "Campus Visitor / Parent / Guest" },
  { value: "STAFF", label: "University Staff" },
  { value: "FACULTY", label: "Faculty / Professor" },
  { value: "SECURITY", label: "Campus Security / Desk" },
  { value: "VENDOR", label: "Cafeteria / Campus Vendor" },
  { value: "OTHER", label: "Other Campus Member" },
];

const UNIVERSITY_ID_REGEX = /^\d{2,3}U\d[A-Z]\d{4}$/;

export function RegisterPage() {
  const navigate = useNavigate();
  const { loginWithToken } = useAuth();

  const [accountMode, setAccountMode] = useState<"STUDENT" | "NON_STUDENT">("STUDENT");
  const [nonStudentCategory, setNonStudentCategory] = useState<Exclude<UserCategory, "STUDENT">>("VISITOR");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);
  const [createdBanner, setCreatedBanner] = useState<{ accessId: string; message: string } | null>(null);

  const normalizedId = registrationNumber.trim().toUpperCase();
  const idMatchesFormat = UNIVERSITY_ID_REGEX.test(normalizedId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPendingNotice(null);
    setLoading(true);

    const userCategory: UserCategory = accountMode === "STUDENT" ? "STUDENT" : nonStudentCategory;

    try {
      const res = await apiRequest<{
        ok: boolean;
        requiresAdminApproval?: boolean;
        message: string;
        devOtpPreview?: string;
        token?: string;
        user?: UserProfile;
        accessId?: string;
      }>("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          userCategory,
          registrationNumber: accountMode === "STUDENT" ? normalizedId : undefined,
          fullName,
          email: email.trim() || undefined,
          password,
        }),
      });

      if (res.token && res.user) {
        loginWithToken(res.token, res.user);
        setCreatedBanner({
          accessId: res.accessId || res.user.accessCode || normalizedId,
          message: res.message,
        });
        return;
      }

      if (res.requiresAdminApproval) {
        setPendingNotice(res.message);
      } else {
        navigate("/verify-otp", {
          state: {
            registrationNumber: normalizedId,
            devOtpPreview: res.devOtpPreview,
          },
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  if (createdBanner) {
    return (
      <div className="flex min-h-screen flex-col justify-center bg-[#070B14] px-4 py-12">
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="flex justify-center">
            <Link to="/">
              <BrandLogo />
            </Link>
          </div>

          <div className="glass-card rounded-2xl p-6 text-center sm:p-8">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
            <h1 className="mt-4 text-xl font-bold text-white">Account Created &amp; Active</h1>
            <p className="mt-2 text-sm text-slate-300">{createdBanner.message}</p>

            <div className="mt-5 rounded-xl border border-blue-500/30 bg-blue-950/35 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">Your Campus ID</p>
              <p className="mt-1 whitespace-nowrap font-mono text-xl font-bold text-blue-300">{createdBanner.accessId}</p>
              <p className="mt-1 text-[11px] text-slate-400">
                Save this ID to sign in anytime (visitors &amp; staff can also sign in with Name + Category).
              </p>
            </div>

            <button
              type="button"
              onClick={() => navigate("/dashboard")}
              className="mt-6 w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
            >
              Enter FINDR Dashboard →
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#070B14] px-4 py-12">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <Link to="/">
            <BrandLogo />
          </Link>
        </div>

        <div className="glass-card rounded-2xl p-6 sm:p-8">
          <h1 className="text-xl font-bold text-white">Create Your FINDR Account</h1>
          <p className="mt-1 text-sm text-slate-400">
            Students create an ID with Aurora University format; visitors, staff, and others register with their name and category.
          </p>

          {/* Role / Affiliation Selector */}
          <div className="mt-5 grid grid-cols-2 gap-2 rounded-xl bg-slate-950/80 p-1 ring-1 ring-slate-800">
            <button
              type="button"
              onClick={() => {
                setAccountMode("STUDENT");
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                accountMode === "STUDENT"
                  ? "bg-blue-600 text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <GraduationCap className="h-4 w-4" />
              Student ID
            </button>
            <button
              type="button"
              onClick={() => {
                setAccountMode("NON_STUDENT");
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                accountMode === "NON_STUDENT"
                  ? "bg-violet-600 text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Users className="h-4 w-4" />
              Visitor / Staff / Other
            </button>
          </div>

          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-blue-500/20 bg-blue-950/30 p-3 text-xs text-blue-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
            <span>
              {accountMode === "STUDENT"
                ? "Enter your Aurora University registration format (e.g. 252U1R1235) and set a password to activate your student ID."
                : "Select your campus category, enter your full name, and set a password to receive your personal Campus Access ID."}
            </span>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          {pendingNotice && (
            <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-950/40 px-3.5 py-3 text-xs text-amber-200">
              {pendingNotice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {accountMode === "STUDENT" ? (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-300">
                    University Registration Number *
                  </label>
                  {normalizedId.length > 0 && (
                    <span
                      className={`font-mono text-[10px] ${
                        idMatchesFormat ? "text-emerald-400" : "text-amber-400"
                      }`}
                    >
                      {idMatchesFormat ? "✓ Valid Aurora Format" : "Format: 252U1R1235"}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. 252U1R1505"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 font-mono text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Campus Category *
                </label>
                <select
                  value={nonStudentCategory}
                  onChange={(e) => setNonStudentCategory(e.target.value as Exclude<UserCategory, "STUDENT">)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
                >
                  {VISITOR_STAFF_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={accountMode === "STUDENT" ? "As recorded by university" : "Your full name"}
                className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Email (Optional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="For match & handover alerts"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Set Password (min 8 characters) *
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Choose a strong password"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading || (accountMode === "STUDENT" && !idMatchesFormat)}
              className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition disabled:opacity-50 ${
                accountMode === "STUDENT"
                  ? "bg-blue-600 hover:bg-blue-500"
                  : "bg-violet-600 hover:bg-violet-500"
              }`}
            >
              <UserCheck className="h-4 w-4" />
              {loading
                ? "Creating Account..."
                : accountMode === "STUDENT"
                  ? "Create Student ID & Set Password"
                  : `Create ${nonStudentCategory} Account`}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-400">
            Already have an account?{" "}
            <Link to="/login" className="text-blue-400 hover:text-blue-300">
              Sign in here
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
