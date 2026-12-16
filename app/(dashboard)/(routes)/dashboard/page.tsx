"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import TopicSelector from "@/components/interview/topic-selector";
import { Card } from "@/components/ui/card";
import {
  ChevronRight,
  Loader2,
  Play,
  AlertTriangle,
  CheckCircle2,
  CircleDot,
} from "lucide-react";
import { useInterviewStore } from "@/lib/store/interview-store";

function hasFailedEvaluation(session: any): boolean {
  return (
    session?.status === "COMPLETED" &&
    (session.overallScore === null || session.overallScore === undefined || session?.report?.evaluationFailed)
  );
}

function getScoreBadgeClasses(score: number): string {
  if (score >= 8) {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
  }
  if (score >= 6) {
    return "border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-400";
  }
  return "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400";
}

export default function DashboardPage() {
  const router = useRouter();
  const { startSession: startSessionStore } = useInterviewStore();

  const [sessions, setSessions] = useState<any[]>([]);
  const [progressData, setProgressData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ total: 0, avgScore: "0.0", tracksCovered: 0 });
  const [targetGoal, setTargetGoal] = useState(3);

  useEffect(() => {
    const savedGoal = localStorage.getItem("conquer_weekly_goal");
    if (savedGoal) {
      setTargetGoal(parseInt(savedGoal, 10) || 3);
    }

    const fetchData = async () => {
      try {
        const res = await fetch("/api/sessions");
        if (res.ok) {
          const data = await res.json();
          setSessions(data);

          const completed = data.filter((s: any) => s.status === "COMPLETED");
          const scored = completed.filter(
            (s: any) => typeof s.overallScore === "number" && Number.isFinite(s.overallScore)
          );
          const totalCompleted = completed.length;

          let avg = "0.0";
          if (scored.length > 0) {
            const sum = scored.reduce((acc: number, curr: any) => acc + curr.overallScore, 0);
            avg = (sum / scored.length).toFixed(1);
          }

          const uniqueTopics = new Set(data.map((s: any) => s.topic));

          setStats({
            total: totalCompleted,
            avgScore: avg,
            tracksCovered: uniqueTopics.size,
          });
        }
      } catch (error) {
        console.error("Failed to load dashboard data:", error);
      }

      try {
        const res = await fetch("/api/progress");
        if (res.ok) {
          const pData = await res.json();
          setProgressData(pData);
        }
      } catch (e) {
        console.error("Failed to fetch progress:", e);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const handleResume = (session: any) => {
    startSessionStore(
      session.id,
      session.topic,
      session.difficulty,
      session.mode,
      session.subTopic
    );
    router.push("/interview");
  };

  const handleReview = (sessionId: string) => {
    router.push(`/history?sessionId=${sessionId}`);
  };

  const handleTrainGaps = async (weakestTopic: string) => {
    setLoading(true);
    try {
      const response = await fetch("/api/sessions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          topic: weakestTopic,
          difficulty: "Medium",
          mode: "WEAKNESS_TRAINER",
        }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        throw new Error(errBody?.error || "Failed to start weakness trainer session");
      }

      const session = await response.json();
      startSessionStore(
        session.id,
        session.topic,
        session.difficulty,
        session.mode,
        session.subTopic
      );
      router.push("/interview");
    } catch (e) {
      console.error(e);
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-500" strokeWidth={1.5} aria-hidden="true" />
        <p className="text-muted-foreground text-sm">Loading workspace</p>
      </div>
    );
  }

  const recentSessions = sessions.slice(0, 3);
  const hasActiveSession = sessions.some((s) => s.status === "ACTIVE");

  const completedThisWeek = sessions.filter((s) => {
    if (s.status !== "COMPLETED") return false;
    const createdDate = new Date(s.createdAt);
    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
    return createdDate >= oneWeekAgo;
  }).length;

  const weeklyProgressPercentage = Math.min(100, Math.round((completedThisWeek / targetGoal) * 100));

  const allWeakAreas = progressData
    .flatMap((p: any) =>
      (p.weakAreas || []).map((w: string) => ({ topic: p.topic, text: w }))
    )
    .slice(0, 3);

  const weakestTopicRecord = progressData
    .filter((p) => p.weakAreas && p.weakAreas.length > 0)
    .sort((a, b) => a.avgScore - b.avgScore)[0];

  return (
    <div className="max-w-7xl mx-auto px-6 py-8 space-y-8 pb-24">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-6">
        <div className="flex items-center gap-4">
          <div className="relative w-10 h-10 shrink-0 select-none pointer-events-none">
            <Image
              src="/logo-ai.png"
              alt="Conquer"
              fill
              sizes="40px"
              className="object-contain"
            />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl md:text-3xl font-medium tracking-[-0.02em] text-neutral-900 dark:text-neutral-100">
              Prep workspace
            </h1>
            <p className="text-sm text-muted-foreground">
              Configure a mock interview session or review recent evaluations
            </p>
          </div>
        </div>
        {hasActiveSession && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-400 text-xs font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" aria-hidden="true" />
            Active session in progress
          </div>
        )}
      </div>

      {/* Stats Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="bg-card border-neutral-200 dark:border-neutral-800 p-5 space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground block">
            Completed sessions
          </span>
          <div className="text-3xl font-medium tabular-nums text-foreground">
            {stats.total}
          </div>
          <p className="text-xs text-muted-foreground">Evaluations recorded</p>
        </Card>

        <Card className="bg-card border-neutral-200 dark:border-neutral-800 p-5 space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground block">
            Overall score average
          </span>
          <div className="text-3xl font-medium tabular-nums text-foreground flex items-baseline gap-1">
            <span>{stats.avgScore}</span>
            <span className="text-sm font-normal text-muted-foreground">/10</span>
          </div>
          <p className="text-xs text-muted-foreground">Across scored rubrics</p>
        </Card>

        <Card className="bg-card border-neutral-200 dark:border-neutral-800 p-5 space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground block">
            Tracks practiced
          </span>
          <div className="text-3xl font-medium tabular-nums text-foreground">
            {stats.tracksCovered}
          </div>
          <p className="text-xs text-muted-foreground">Tracks attempted</p>
        </Card>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Session Builder */}
        <div className="lg:col-span-8">
          <TopicSelector />
        </div>

        {/* Right Rail: Recent Activity, Weak Areas, Weekly Target */}
        <div className="lg:col-span-4 space-y-6">
          {/* Recent Activity */}
          <div className="space-y-3">
            <h2 className="text-sm font-medium text-foreground">Recent sessions</h2>
            {recentSessions.length === 0 ? (
              <Card className="bg-card border-dashed border-neutral-200 dark:border-neutral-800 p-6 text-center space-y-1.5">
                <p className="text-sm font-medium text-foreground">No sessions recorded</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Select a track on the left to start your first interview.
                </p>
              </Card>
            ) : (
              <div className="space-y-3">
                {recentSessions.map((session) => {
                  const isCompleted = session.status === "COMPLETED";
                  const failedEval = hasFailedEvaluation(session);
                  const dateLabel = new Date(session.createdAt).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  });

                  return (
                    <Card
                      key={session.id}
                      className="bg-card border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 transition-colors"
                    >
                      <div className="p-4 space-y-3">
                        <div className="flex justify-between items-start gap-3">
                          <div className="space-y-1 min-w-0">
                            <h3 className="text-sm font-medium truncate text-foreground">
                              {session.topic}
                            </h3>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                              <span>{session.difficulty}</span>
                              <span aria-hidden="true">&middot;</span>
                              <span>{dateLabel}</span>
                            </div>
                          </div>
                          {isCompleted ? (
                            failedEval ? (
                              <span className="px-2 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs font-medium shrink-0">
                                Failed
                              </span>
                            ) : (
                              <div
                                className={`px-2 py-0.5 rounded border text-xs font-medium tabular-nums shrink-0 ${getScoreBadgeClasses(
                                  session.overallScore
                                )}`}
                              >
                                {session.overallScore.toFixed(1)}
                              </div>
                            )
                          ) : (
                            <span className="px-2 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs font-medium shrink-0">
                              Active
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between border-t border-neutral-200 dark:border-neutral-800 pt-3">
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {isCompleted ? `${session.totalTurns} turns` : "In progress"}
                          </span>
                          {isCompleted ? (
                            <button
                              onClick={() => handleReview(session.id)}
                              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 dark:hover:text-indigo-300 inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              Review scorecard
                              <ChevronRight className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                            </button>
                          ) : (
                            <button
                              onClick={() => handleResume(session)}
                              className="px-3 py-1 rounded-md bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-white text-white dark:text-neutral-950 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                              Resume
                            </button>
                          )}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>

          {/* Priority Gaps */}
          <div className="space-y-3">
            <h2 className="text-sm font-medium text-foreground">Top gaps to practice</h2>
            <Card className="p-5 border-neutral-200 dark:border-neutral-800 bg-card space-y-4">
              {allWeakAreas.length === 0 ? (
                <div className="text-center py-3 space-y-2">
                  <CheckCircle2
                    className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mx-auto"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <p className="text-xs text-muted-foreground">No recurring gaps logged yet.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <ul className="space-y-2">
                    {allWeakAreas.map((gap, i) => (
                      <li
                        key={i}
                        className="text-xs text-foreground/90 flex items-start gap-2.5 leading-relaxed bg-neutral-100 dark:bg-neutral-900 p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800"
                      >
                        <AlertTriangle
                          className="w-4 h-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <div className="space-y-0.5">
                          <span className="font-medium text-muted-foreground block">
                            {gap.topic}
                          </span>
                          <span>{gap.text}</span>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {weakestTopicRecord && (
                    <button
                      onClick={() => handleTrainGaps(weakestTopicRecord.topic)}
                      className="w-full py-2 px-3 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-900 text-foreground font-medium text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <CircleDot className="w-4 h-4 text-rose-500" strokeWidth={1.5} aria-hidden="true" />
                      Practice gaps: {weakestTopicRecord.topic}
                    </button>
                  )}
                </div>
              )}
            </Card>
          </div>

          {/* Weekly Target */}
          <div className="space-y-3">
            <h2 className="text-sm font-medium text-foreground">Weekly goal</h2>
            <Card className="p-5 border-neutral-200 dark:border-neutral-800 bg-card flex items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-2xl font-medium tabular-nums text-foreground">
                  {completedThisWeek}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    / {targetGoal} sessions
                  </span>
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {completedThisWeek >= targetGoal
                    ? "Weekly target met."
                    : "Completed sessions in the past 7 days"}
                </p>
              </div>

              <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 64 64" aria-hidden="true">
                  <circle
                    cx="32"
                    cy="32"
                    r="26"
                    className="stroke-neutral-200 dark:stroke-neutral-800 fill-none"
                    strokeWidth="5"
                  />
                  <circle
                    cx="32"
                    cy="32"
                    r="26"
                    className="stroke-indigo-600 dark:stroke-indigo-400 fill-none transition-[stroke-dashoffset] duration-500"
                    strokeWidth="5"
                    strokeDasharray={2 * Math.PI * 26}
                    strokeDashoffset={2 * Math.PI * 26 * (1 - weeklyProgressPercentage / 100)}
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center text-xs font-medium tabular-nums text-foreground">
                  {weeklyProgressPercentage}%
                </div>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
