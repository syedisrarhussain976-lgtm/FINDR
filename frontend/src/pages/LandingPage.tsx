import { motion } from "framer-motion";
import {
  ArrowRight,
  Bot,
  Compass,
  Eye,
  FileSearch,
  Lock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Waypoints,
} from "lucide-react";
import { Link } from "react-router-dom";
import { BrandLogo } from "../components/Badges";

export function LandingPage() {
  const agents = [
    { name: "Vision Agent", icon: Eye, desc: "Gemini multimodal image extraction for colours, material, brand & identifying clues." },
    { name: "Description Agent", icon: FileSearch, desc: "Semantic embedding & synonym matching across differently phrased student reports." },
    { name: "Context Agent", icon: MapPin, desc: "Haversine campus proximity & Asia/Kolkata timestamp plausibility analysis." },
    { name: "Matching Agent", icon: Sparkles, desc: "Explainable 35/30/20/15 weighted scoring with contradiction penalties." },
    { name: "Verification Agent", icon: Lock, desc: "Private scrypt-hashed ownership prompts never exposed to LLMs or finders." },
    { name: "Recovery Agent", icon: Waypoints, desc: "Dual-party availability, safe handover points, and A* campus navigation." },
  ];

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070B14]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <BrandLogo />
          <div className="flex items-center gap-3">
            <Link
              to="/login"
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
            >
              Student Sign In
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-blue-950/50 transition hover:bg-blue-500"
            >
              Verify University ID
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden px-4 pb-20 pt-16 sm:px-6 lg:px-8 lg:pt-24">
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px] bg-[radial-gradient(ellipse_at_top,_rgba(37,99,235,0.22),_rgba(124,58,237,0.08)_50%,_transparent_80%)]" />
        <div className="mx-auto max-w-5xl text-center">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="inline-flex items-center gap-2 rounded-full border border-blue-500/25 bg-blue-500/10 px-3.5 py-1 text-xs font-medium text-blue-300"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Exclusive to Aurora University • Bhongir Campus, Telangana
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.05 }}
            className="mt-6 text-4xl font-extrabold tracking-tight text-white sm:text-6xl"
          >
            Don&apos;t make students search.
            <span className="block bg-gradient-to-r from-blue-400 via-indigo-300 to-violet-400 bg-clip-text text-transparent">
              Let FINDR investigate for them.
            </span>
          </motion.h1>

          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
            An autonomous 6-agent AI Lost &amp; Found platform combining multimodal image intelligence,
            semantic matching, private ownership verification, and live A* campus walking navigation.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-xl shadow-blue-950/60 transition hover:bg-blue-500"
            >
              Launch Campus Portal
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/70 px-6 py-3 text-sm font-semibold text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
            >
              Register with University ID
            </Link>
          </div>
        </div>
      </section>

      {/* 6 Autonomous Agents Grid */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="mb-10 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
              Coordinated Multi-Agent Architecture
            </p>
            <h2 className="mt-1.5 text-2xl font-bold text-white sm:text-3xl">
              Six specialized agents. One deterministic orchestrator.
            </h2>
          </div>
          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-1.5 text-xs text-slate-300">
            <Bot className="h-4 w-4 text-violet-400" />
            Real database pipelines &amp; audit logs
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {agents.map((agent) => {
            const Icon = agent.icon;
            return (
              <div key={agent.name} className="glass-card rounded-2xl p-5 transition hover:border-blue-500/35">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/15 text-blue-400 ring-1 ring-blue-500/25">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-white">{agent.name}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{agent.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Campus & Security Highlight */}
      <section className="mx-auto max-w-7xl px-4 pb-20 pt-6 sm:px-6 lg:px-8">
        <div className="glass-card grid gap-8 rounded-2xl p-6 sm:p-10 lg:grid-cols-2">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-violet-500/15 px-2.5 py-1 text-xs font-medium text-violet-300">
              <Compass className="h-3.5 w-3.5" />
              Aurora Bhongir Campus Navigation
            </span>
            <h3 className="mt-4 text-2xl font-bold text-white">
              Live GPS tracking, accessible A* routing &amp; QR indoor checkpoints
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Navigate safely to designated recovery handover spots with real-time deviation detection,
              wheelchair-accessible ramp filtering, and admin-verified campus survey geometry.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              Hackathon Quick-Test Access
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Pre-seeded sample registry accounts are available on the Sign In page for demonstration:
            </p>
            <ul className="mt-3 space-y-2 font-mono text-xs text-slate-300">
              <li>Lost Owner: 252U1R1235 / AuroraStudent@2026</li>
              <li>Found Reporter: 252U1R1248 / AuroraStudent@2026</li>
              <li>Campus Admin: 252U1R0001 / AuroraAdmin@2026</li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
