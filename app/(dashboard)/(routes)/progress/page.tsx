"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Loader2,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export default function ProgressPage() {
  const router = useRouter();

  const [progressData, setProgressData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchProgress = async () => {
      try {
        const res = await fetch("/api/progress");
        if (res.ok) {
          const data = await res.json();
          setProgressData(data);
        }
      } catch (err) {
        console.error("Failed to load progress:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchProgress();
  }, []);

  const getDaysAgo = (dateStr: string) => {
    const diffTime = Math.abs(new Date().getTime() - new Date(dateStr).getTime());
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return "Today";
    if (diffDays === 1) return "Yesterday";
    return `${diffDays} days ago`;
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-500" strokeWidth={1.5} aria-hidden="true" />
        <p className="text-muted-foreground text-sm">Loading performance analytics</p>
      </div>
    );
  }

  const allStrengths = Array.from(
    new Set(progressData.flatMap((p) => p.strengths || []))
  ).slice(0, 6);

  const allWeakAreas = Array.from(
    new Set(progressData.flatMap((p) => p.weakAreas || []))
  ).slice(0, 6);

  const hasData = progressData.length > 0;

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8 pb-24">
      {/* Header */}
      <div className="border-b border-border pb-6 space-y-1">
        <h1 className="text-2xl md:text-3xl font-medium tracking-[-0.02em] text-foreground">
          Performance analytics
        </h1>
        <p className="text-muted-foreground text-sm">
          Track average scores across interview tracks alongside recurring strengths and gaps
        </p>
      </div>

      {!hasData ? (
        <Card className="border-dashed border-border p-12 text-center flex flex-col items-center justify-center min-h-[340px] bg-card space-y-3">
          <Activity
            className="w-6 h-6 text-muted-foreground"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <h2 className="text-base font-medium text-foreground">No analytics recorded yet</h2>
          <p className="text-sm text-muted-foreground max-w-md leading-relaxed">
            Complete a mock interview session and generate a scorecard to populate category averages, strengths, and gap tracking.
          </p>
          <button
            type="button"
            onClick={() => router.push("/dashboard")}
            className="mt-2 h-10 px-5 rounded-lg bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-white text-white dark:text-neutral-950 text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            Start first session
            <ArrowRight className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </Card>
      ) : (
        <div className="space-y-8">
          {/* Categories Grid */}
          <div className="space-y-4">
            <h2 className="text-sm font-medium text-foreground">Track breakdown</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {progressData.map((category) => {
                const score = typeof category.avgScore === "number" ? category.avgScore : 0;
                const radius = 32;
                const circumference = 2 * Math.PI * radius;
                const strokeDashoffset = circumference - (score / 10) * circumference;

                let ringColor = "stroke-rose-500";
                if (score >= 8) ringColor = "stroke-emerald-500";
                else if (score >= 6) ringColor = "stroke-indigo-500";

                return (
                  <Card
                    key={category.id}
                    className="bg-card border-border hover:border-neutral-400 dark:hover:border-neutral-700 transition-colors"
                  >
                    <CardContent className="p-5 flex flex-col items-center justify-between h-full text-center gap-4">
                      <div className="relative w-20 h-20 flex items-center justify-center">
                        <svg className="w-full h-full -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                          <circle
                            cx="40"
                            cy="40"
                            r={radius}
                            className="stroke-neutral-200 dark:stroke-neutral-800 fill-none"
                            strokeWidth="5"
                          />
                          <circle
                            cx="40"
                            cy="40"
                            r={radius}
                            className={`${ringColor} fill-none transition-[stroke-dashoffset] duration-500`}
                            strokeWidth="5"
                            strokeDasharray={circumference}
                            strokeDashoffset={strokeDashoffset}
                            strokeLinecap="round"
                          />
                        </svg>
                        <div className="absolute text-center tabular-nums">
                          <span className="text-xl font-medium text-foreground">
                            {score.toFixed(1)}
                          </span>
                          <span className="text-xs text-muted-foreground block leading-none">/10</span>
                        </div>
                      </div>

                      <div className="space-y-1 w-full">
                        <h3 className="font-medium text-sm text-foreground truncate">
                          {category.topic}
                        </h3>
                        <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                          <span>
                            {category.sessionsCount} session{category.sessionsCount === 1 ? "" : "s"}
                          </span>
                          <span aria-hidden="true">&middot;</span>
                          <span>{getDaysAgo(category.lastPracticed)}</span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>

          {/* Aggregated Insights Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h2 className="text-sm font-medium text-foreground flex items-center gap-2">
                <CheckCircle2
                  className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                Recurring strengths
              </h2>
              <Card className="bg-card border-border p-5 min-h-[200px]">
                {allStrengths.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-10">
                    No insights aggregated yet.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {allStrengths.map((str, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-sm text-foreground/90 leading-relaxed">
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-2 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{str}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <div className="space-y-3">
              <h2 className="text-sm font-medium text-foreground flex items-center gap-2">
                <AlertTriangle
                  className="w-4 h-4 text-rose-600 dark:text-rose-400"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                Recurring gaps
              </h2>
              <Card className="bg-card border-border p-5 min-h-[200px]">
                {allWeakAreas.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-10">
                    No gaps logged yet.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {allWeakAreas.map((gap, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-sm text-foreground/90 leading-relaxed">
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-rose-500 mt-2 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{gap}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
