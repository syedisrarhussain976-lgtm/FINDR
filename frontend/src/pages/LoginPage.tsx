import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GraduationCap, KeyRound, Lock, ShieldCheck, Users } from "lucide-react";
import { BrandLogo } from "../components/Badges";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../services/api";
import type { UserCategory, UserProfile } from "../types";

export function LoginPage() {
  const { loginWithToken } = useAuth();
  const navigate = useNavigate();

  const [loginMode, setLoginMode] = useState<"ID" | "NAME_CATEGORY">("ID");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [fullName, setFullName] = useState("");
  const [userCategory, setUserCategory] = useState<Exclude<UserCategory, "STUDENT">>("VISITOR");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Password reset modal state
  const [showReset, setShowReset] = useState(false);
  const [resetReg, setResetReg] = useState("");
  const [resetOtp, setResetOtp] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetStage, setResetStage] = useState<"request" | "confirm">("request");
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const payload =
        loginMode === "ID"
          ? { registrationNumber, password }
          : { fullName, userCategory, password };

      const res = await apiRequest<{ ok: boolean; token: string; user: UserProfile }>("/auth/login", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      loginWithToken(res.token, res.user);
      navigate(res.user.role === "ADMIN" ? "/admin" : "/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetNotice(null);
    try {
      if (resetStage === "request") {
        const res = await apiRequest<{ message: string; devOtpPreview?: string }>("/auth/password-reset", {
          method: "POST",
          body: JSON.stringify({ action: "request", registrationNumber: resetReg }),
        });
        setResetNotice(
          res.devOtpPreview
            ? `${res.message} [DEV OTP PREVIEW: ${res.devOtpPreview}]`
            : res.message
        );
        setResetStage("confirm");
      } else {
        const res = await apiRequest<{ message: string }>("/auth/password-reset", {
          method: "POST",
          body: JSON.stringify({
            action: "confirm",
            registrationNumber: resetReg,
            otp: resetOtp,
            newPassword: resetPassword,
          }),
        });
        setResetNotice(res.message);
        setShowReset(false);
        setResetStage("request");
      }
    } catch (err) {
      setResetNotice(err instanceof Error ? err.message : "Password reset failed.");
    }
  };

  const fillDemo = (reg: string, pass: string) => {
    setLoginMode("ID");
    setRegistrationNumber(reg);
    setPassword(pass);
    setError(null);
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#070B14] px-4 py-12">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <Link to="/">
            <BrandLogo />
          </Link>
        </div>

        <div className="glass-card rounded-2xl p-6 sm:p-8">
          <div className="mb-5">
            <h1 className="text-xl font-bold text-white">Aurora Campus Sign In</h1>
            <p className="mt-1 text-sm text-slate-400">
              Sign in with your University/Access ID or with your Visitor/Staff name &amp; category.
            </p>
          </div>

          <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-slate-950/80 p-1 ring-1 ring-slate-800">
            <button
              type="button"
              onClick={() => {
                setLoginMode("ID");
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                loginMode === "ID" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              <GraduationCap className="h-4 w-4" />
              Student / Access ID
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginMode("NAME_CATEGORY");
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                loginMode === "NAME_CATEGORY" ? "bg-violet-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              <Users className="h-4 w-4" />
              Visitor / Staff Name
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            {loginMode === "ID" ? (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  University Registration Number or Campus Access ID
                </label>
                <input
                  type="text"
                  required
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. 252U1R1235 or VIS-A1B2C3"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 font-mono text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">Category</label>
                  <select
                    value={userCategory}
                    onChange={(e) => setUserCategory(e.target.value as Exclude<UserCategory, "STUDENT">)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
                  >
                    <option value="VISITOR">Campus Visitor / Parent / Guest</option>
                    <option value="STAFF">University Staff</option>
                    <option value="FACULTY">Faculty / Professor</option>
                    <option value="SECURITY">Campus Security / Desk</option>
                    <option value="VENDOR">Cafeteria / Campus Vendor</option>
                    <option value="OTHER">Other Campus Member</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter the exact name you registered with"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
              </>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              {submitting ? "Verifying credentials..." : "Sign In"}
            </button>
          </form>

          <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
            <button
              type="button"
              onClick={() => setShowReset((v) => !v)}
              className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Forgot password?
            </button>
            <Link to="/register" className="text-blue-400 hover:text-blue-300">
              Create ID / Register →
            </Link>
          </div>

          {showReset && (
            <form onSubmit={handleReset} className="mt-5 space-y-3 rounded-xl border border-slate-800 bg-slate-950/80 p-4">
              <p className="text-xs font-semibold text-white">Reset Student Password</p>
              {resetNotice && <p className="text-xs text-blue-300">{resetNotice}</p>}
              <input
                type="text"
                required
                value={resetReg}
                onChange={(e) => setResetReg(e.target.value.toUpperCase())}
                placeholder="Registration Number"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white"
              />
              {resetStage === "confirm" && (
                <>
                  <input
                    type="text"
                    required
                    value={resetOtp}
                    onChange={(e) => setResetOtp(e.target.value)}
                    placeholder="6-digit OTP"
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    placeholder="New password (min 8 chars)"
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </>
              )}
              <button
                type="submit"
                className="w-full rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700"
              >
                {resetStage === "request" ? "Send Reset Code" : "Confirm New Password"}
              </button>
            </form>
          )}
        </div>

        {/* Clearly Labelled Demo Shortcuts for Judges */}
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-300">
            <ShieldCheck className="h-4 w-4 text-violet-400" />
            Demonstration Accounts (Click to Autofill)
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => fillDemo("252U1R1235", "AuroraStudent@2026")}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:border-blue-500/50 hover:text-white"
            >
              Lost Owner
            </button>
            <button
              type="button"
              onClick={() => fillDemo("252U1R1248", "AuroraStudent@2026")}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:border-blue-500/50 hover:text-white"
            >
              Finder Student
            </button>
            <button
              type="button"
              onClick={() => fillDemo("252U1R0001", "AuroraAdmin@2026")}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] font-medium text-violet-300 hover:border-violet-500/50 hover:text-white"
            >
              Campus Admin
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
