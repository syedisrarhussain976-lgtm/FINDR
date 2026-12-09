import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { BrandLogo } from "../components/Badges";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../services/api";
import type { UserProfile } from "../types";

export function VerifyOtpPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { loginWithToken } = useAuth();
  const state = (location.state || {}) as { registrationNumber?: string; devOtpPreview?: string };

  const [registrationNumber, setRegistrationNumber] = useState(state.registrationNumber || "");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ ok: boolean; token: string; user: UserProfile }>("/auth/verify", {
        method: "POST",
        body: JSON.stringify({ registrationNumber, otp }),
      });
      loginWithToken(res.token, res.user);
      navigate("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "OTP verification failed.");
    } finally {
      setLoading(false);
    }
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
          <h1 className="text-xl font-bold text-white">Verify Institutional OTP</h1>
          <p className="mt-1 text-sm text-slate-400">
            Enter the 6-digit verification code sent to your university contact.
          </p>

          {state.devOtpPreview && (
            <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-950/40 p-3 font-mono text-xs text-amber-200">
              SMTP unconfigured in dev mode — Test OTP: <strong>{state.devOtpPreview}</strong>
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleVerify} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Registration Number</label>
              <input
                type="text"
                required
                value={registrationNumber}
                onChange={(e) => setRegistrationNumber(e.target.value.toUpperCase())}
                className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 font-mono text-sm text-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">6-Digit OTP</label>
              <input
                type="text"
                required
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.4em] text-white"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {loading ? "Activating Account..." : "Verify & Activate"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
