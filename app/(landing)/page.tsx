import Link from "next/link";
import Image from "next/image";
import { ArrowRight, FileText, GitBranch, SlidersHorizontal } from "lucide-react";

const SAMPLE_DIMENSIONS = [
  { label: "Technical depth", score: "8.4", pct: "84%", highlight: true },
  { label: "Follow-up handling", score: "8.1", pct: "81%", highlight: false },
  { label: "Specificity", score: "8.0", pct: "80%", highlight: false },
  { label: "Problem solving", score: "7.8", pct: "78%", highlight: false },
  { label: "Communication", score: "7.4", pct: "74%", highlight: false },
  { label: "STAR alignment", score: "7.1", pct: "71%", highlight: false },
] as const;

const CAPABILITIES = [
  {
    title: "Resume-aware probing",
    body: "Extracts text from your uploaded PDF so follow-up questions challenge the architecture and trade-offs on your own resume.",
    icon: FileText,
  },
  {
    title: "Concept graph progression",
    body: "Steps through prerequisite and advanced nodes across DSA, system design, behavioral STAR, and frontend/backend tracks.",
    icon: GitBranch,
  },
  {
    title: "Six-dimension rubric",
    body: "Grades individual turns, tracks recurring weak areas, and outputs a printable scorecard after each session.",
    icon: SlidersHorizontal,
  },
] as const;

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between overflow-x-hidden">
      {/* Header */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 border-b border-slate-800/80">
        <Link href="/" className="flex items-center shrink-0">
          <div className="relative h-8 w-[104px] sm:h-9 sm:w-[118px]">
            <Image
              src="/logo-horizontal-dark.png"
              alt="Conquer"
              fill
              sizes="(max-width: 640px) 104px, 118px"
              className="object-contain object-left"
              priority
            />
          </div>
        </Link>

        <nav className="flex items-center gap-3 sm:gap-6 shrink-0">
          <Link
            href="/sign-in"
            className="hidden sm:inline text-sm font-normal text-slate-300 hover:text-slate-50 transition-colors"
          >
            Sign in
          </Link>
          <Link
            href="/sign-up"
            className="inline-flex items-center justify-center h-9 px-3.5 sm:px-4 rounded-lg bg-slate-100 hover:bg-white text-slate-950 text-sm font-medium transition-colors whitespace-nowrap"
          >
            Start practicing
          </Link>
        </nav>
      </header>

      {/* Main Split Hero */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-12 lg:py-16 space-y-16">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left: Product Copy & Primary Actions */}
          <div className="min-w-0 lg:col-span-5 space-y-6 text-left">
            <h1 className="text-3xl sm:text-5xl lg:text-[50px] font-medium tracking-[-0.025em] leading-[1.08] text-slate-50">
              Technical interviews graded against a rubric
            </h1>

            <p className="text-base sm:text-lg text-slate-300 font-normal leading-relaxed max-w-md">
              Upload your resume, handle adaptive technical follow-ups under realistic pressure, and review per-turn scores across six engineering criteria.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                href="/sign-up"
                className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-slate-100 hover:bg-white text-slate-950 text-sm font-medium transition-colors"
              >
                Start practicing
                <ArrowRight className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              </Link>
              <Link
                href="/sign-in"
                className="inline-flex items-center justify-center h-11 px-5 rounded-lg border border-slate-800 bg-slate-900/60 hover:bg-slate-900 text-slate-200 text-sm font-medium transition-colors"
              >
                Sign in
              </Link>
            </div>

            <p className="text-xs text-slate-400 pt-1">
              Tracks: Data Structures &amp; Algorithms · System Design · Behavioral · Frontend/Backend
            </p>
          </div>

          {/* Right: Static Sample Simulation Frame */}
          <div className="min-w-0 lg:col-span-7">
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 overflow-hidden">
              {/* Top Console Bar */}
              <div className="px-4 sm:px-5 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 sm:gap-3 bg-slate-900">
                <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
                  <span className="text-slate-200 font-medium">System Design</span>
                  <span className="text-slate-500">/</span>
                  <span className="text-slate-400">Medium</span>
                  <span className="px-2 py-0.5 rounded border border-indigo-500/30 bg-indigo-500/10 text-indigo-300 font-medium break-words">
                    DistributedCache &rarr; CacheConsistency
                  </span>
                </div>
                <div className="px-2.5 py-1 rounded border border-slate-700 bg-slate-950 text-xs font-medium tabular-nums text-slate-100 shrink-0">
                  Score 7.8 / 10
                </div>
              </div>

              {/* Sample Resume Context + Turn */}
              <div className="p-4 sm:p-5 space-y-4 border-b border-slate-800">
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 flex items-start sm:items-center justify-between gap-3 text-xs">
                  <span className="text-slate-300 min-w-0">
                    Sample resume context: Samir Patel &mdash; LedgerQueue worker pool (42k jobs/min)
                  </span>
                  <span className="text-slate-400 shrink-0 tabular-nums">Turn 4</span>
                </div>

                <div className="space-y-2.5">
                  <p className="text-sm text-slate-100 leading-relaxed">
                    Interviewer: LedgerQueue workers read stale shard state during primary failover. How do you stop stale writes and cache stampedes simultaneously?
                  </p>
                  <p className="text-xs text-slate-300 leading-relaxed border-l-2 border-indigo-500/60 pl-3">
                    Candidate: Coalesce duplicate cache misses per key with singleflight, then attach monotonically increasing fencing tokens to Redis lease writes so deposed primaries are rejected.
                  </p>
                </div>
              </div>

              {/* Six-Dimension Rubric Breakdown */}
              <div className="p-5 bg-slate-950/50 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">Rubric breakdown</span>
                  <span className="text-slate-400">Sample simulation preview</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 pt-1">
                  {SAMPLE_DIMENSIONS.map((dim) => (
                    <div key={dim.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">{dim.label}</span>
                        <span className="text-slate-100 font-medium tabular-nums">{dim.score}</span>
                      </div>
                      <div className="h-1.5 w-full rounded-sm bg-slate-800 overflow-hidden">
                        <div
                          className={
                            dim.highlight
                              ? "h-full rounded-sm bg-indigo-500"
                              : "h-full rounded-sm bg-slate-500"
                          }
                          style={{ width: dim.pct }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-10 border-t border-slate-800/80">
          {CAPABILITIES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="p-6 rounded-xl border border-slate-800 bg-slate-900/40 space-y-3 text-left"
              >
                <Icon className="w-4 h-4 text-slate-400" strokeWidth={1.5} aria-hidden="true" />
                <h2 className="text-base font-medium text-slate-100">{item.title}</h2>
                <p className="text-sm text-slate-300 font-normal leading-relaxed">{item.body}</p>
              </div>
            );
          })}
        </section>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-6xl mx-auto px-6 py-6 border-t border-slate-800/80 text-xs text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-4">
        <span>&copy; {new Date().getFullYear()} Conquer &middot; Built by Adithya Chavali</span>
        <div className="flex items-center gap-6">
          <Link href="/sign-in" className="hover:text-slate-200 transition-colors">
            Sign in
          </Link>
          <Link href="/sign-up" className="hover:text-slate-200 transition-colors">
            Create account
          </Link>
        </div>
      </footer>
    </div>
  );
}
