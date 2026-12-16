"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Filter,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Lightbulb,
  X,
  Clock,
  MessageSquare,
  Loader2,
  Globe,
  Copy,
  Check,
  Printer,
  Trash2,
} from "lucide-react";
import { Card } from "@/components/ui/card";

function hasFailedEvaluation(session: any): boolean {
  return (
    session?.status === "COMPLETED" &&
    (session.overallScore === null ||
      session.overallScore === undefined ||
      Boolean(session?.report?.evaluationFailed))
  );
}

function getScorePillClasses(score: number): string {
  if (score >= 8) {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
  }
  if (score >= 6) {
    return "border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-400";
  }
  return "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400";
}

function HistoryContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTopic, setSelectedTopic] = useState("All");
  const [selectedDifficulty, setSelectedDifficulty] = useState("All");

  const [deleteSessionId, setDeleteSessionId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [reviewSession, setReviewSession] = useState<any>(null);
  const [reviewMessages, setReviewMessages] = useState<any[]>([]);
  const [loadingReview, setLoadingReview] = useState(false);

  const [copiedLink, setCopiedLink] = useState(false);
  const [togglingPublic, setTogglingPublic] = useState(false);

  const activeReviewId = searchParams.get("sessionId");

  const confirmDelete = async () => {
    if (!deleteSessionId) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/sessions?sessionId=${deleteSessionId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setSessions((prev) => prev.filter((s) => s.id !== deleteSessionId));
        if (reviewSession?.id === deleteSessionId) {
          setReviewSession(null);
          setReviewMessages([]);
        }
      }
    } catch (e) {
      console.error("Failed to delete session:", e);
    } finally {
      setIsDeleting(false);
      setDeleteSessionId(null);
    }
  };

  useEffect(() => {
    const loadSessions = async () => {
      try {
        const res = await fetch("/api/sessions");
        if (res.ok) {
          const data = await res.json();
          setSessions(data);
        }
      } catch (err) {
        console.error("Failed to load sessions:", err);
      } finally {
        setLoading(false);
      }
    };

    loadSessions();
  }, []);

  const openReview = useCallback(
    async (session: any) => {
      setReviewSession(session);
      setLoadingReview(true);

      if (searchParams.get("sessionId") !== session.id) {
        router.push(`/history?sessionId=${session.id}`);
      }

      try {
        const messagesRes = await fetch(`/api/interview?sessionId=${session.id}`);
        if (messagesRes.ok) {
          const msgs = await messagesRes.json();
          setReviewMessages(msgs.filter((m: any) => m.role !== "system"));
        }
      } catch (e) {
        console.error("Failed to load transcript:", e);
      } finally {
        setLoadingReview(false);
      }
    },
    [router, searchParams]
  );

  useEffect(() => {
    if (activeReviewId && sessions.length > 0) {
      const match = sessions.find((s) => s.id === activeReviewId);
      if (match && match.status === "COMPLETED") {
        openReview(match);
      }
    } else if (!activeReviewId) {
      setReviewSession(null);
      setReviewMessages([]);
    }
  }, [activeReviewId, sessions, openReview]);

  const closeReview = () => {
    setReviewSession(null);
    setReviewMessages([]);
    setCopiedLink(false);
    router.push("/history");
  };

  const togglePublicVisibility = async () => {
    if (!reviewSession) return;
    setTogglingPublic(true);
    const newStatus = !reviewSession.isPublic;
    try {
      const res = await fetch(`/api/sessions/${reviewSession.id}/public`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublic: newStatus }),
      });
      if (res.ok) {
        const updated = await res.json();
        setReviewSession(updated);
        setSessions((prev) =>
          prev.map((s) => (s.id === updated.id ? { ...s, isPublic: updated.isPublic } : s))
        );
      }
    } catch (e) {
      console.error("Failed to toggle public visibility:", e);
    } finally {
      setTogglingPublic(false);
    }
  };

  const copyShareLink = () => {
    if (!reviewSession) return;
    const url = `${window.location.origin}/session/${reviewSession.id}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remainingSecs = secs % 60;
    return `${mins}m ${remainingSecs}s`;
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  const filteredSessions = sessions.filter((s) => {
    const topicMatch = selectedTopic === "All" || s.topic === selectedTopic;
    const diffMatch = selectedDifficulty === "All" || s.difficulty === selectedDifficulty;
    return topicMatch && diffMatch;
  });

  const uniqueTopics = ["All", ...Array.from(new Set(sessions.map((s) => s.topic)))];
  const uniqueDifficulties = ["All", "Easy", "Medium", "Hard"];

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-500" strokeWidth={1.5} aria-hidden="true" />
        <p className="text-muted-foreground text-sm">Loading session history</p>
      </div>
    );
  }

  const reviewEvalFailed = reviewSession ? hasFailedEvaluation(reviewSession) : false;

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8 pb-24 relative">
      {/* Header */}
      <div className="border-b border-border pb-6 space-y-1">
        <h1 className="text-2xl md:text-3xl font-medium tracking-[-0.02em] text-foreground">
          Session history
        </h1>
        <p className="text-muted-foreground text-sm">
          Review completed transcripts, rubric breakdowns, and shareable evaluations
        </p>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-4 bg-card p-4 rounded-xl border border-border">
        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <Filter className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          Filters
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="filter-topic" className="text-xs text-muted-foreground">
            Track
          </label>
          <select
            id="filter-topic"
            value={selectedTopic}
            onChange={(e) => setSelectedTopic(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-input bg-background text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {uniqueTopics.map((topic) => (
              <option key={topic} value={topic}>
                {topic}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="filter-difficulty" className="text-xs text-muted-foreground">
            Difficulty
          </label>
          <select
            id="filter-difficulty"
            value={selectedDifficulty}
            onChange={(e) => setSelectedDifficulty(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-input bg-background text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {uniqueDifficulties.map((diff) => (
              <option key={diff} value={diff}>
                {diff}
              </option>
            ))}
          </select>
        </div>

        <div className="ml-auto text-xs text-muted-foreground tabular-nums">
          {filteredSessions.length} session{filteredSessions.length === 1 ? "" : "s"}
        </div>
      </div>

      {/* Sessions Grid */}
      {filteredSessions.length === 0 ? (
        <Card className="border-dashed border-border bg-card p-12 text-center flex flex-col items-center justify-center min-h-[280px] space-y-2">
          <MessageSquare className="w-6 h-6 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">No matching sessions</p>
          <p className="text-xs text-muted-foreground">
            Adjust the filters above or start a new mock interview from the dashboard.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredSessions.map((session) => {
            const isCompleted = session.status === "COMPLETED";
            const failedEval = hasFailedEvaluation(session);

            return (
              <div
                key={session.id}
                onClick={() => isCompleted && openReview(session)}
                className={`group border border-border rounded-xl bg-card hover:border-neutral-400 dark:hover:border-neutral-700 p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isCompleted ? "cursor-pointer" : "opacity-80"
                }`}
              >
                <div className="flex justify-between items-start gap-3">
                  <div className="space-y-1 min-w-0">
                    <h2 className="font-medium text-base truncate text-foreground group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                      {session.topic}
                    </h2>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="px-2 py-0.5 rounded bg-muted border border-border font-medium">
                        {session.difficulty}
                      </span>
                      <span aria-hidden="true">&middot;</span>
                      <span>{formatDate(session.createdAt)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isCompleted ? (
                      failedEval ? (
                        <span className="px-2 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs font-medium">
                          Unavailable
                        </span>
                      ) : (
                        <div
                          className={`px-2 py-0.5 rounded border text-xs font-medium tabular-nums ${getScorePillClasses(
                            session.overallScore
                          )}`}
                        >
                          {session.overallScore.toFixed(1)}/10
                        </div>
                      )
                    ) : (
                      <span className="px-2 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs font-medium">
                        Active
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteSessionId(session.id);
                      }}
                      aria-label={`Delete ${session.topic} session`}
                      title="Delete session"
                      className="h-8 w-8 rounded-lg bg-muted/60 border border-border hover:bg-muted text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400 inline-flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
                  <div className="flex items-center gap-4 tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                      {formatDuration(session.durationSeconds || 0)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <MessageSquare className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                      {session.totalTurns} turns
                    </span>
                  </div>

                  {isCompleted && (
                    <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-medium">
                      Review
                      <ChevronRight className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Slide-over Review Drawer */}
      {reviewSession && (
        <>
          <div
            onClick={closeReview}
            className="fixed inset-0 bg-black/60 z-40 cursor-pointer"
          />

          <div className="fixed top-0 right-0 h-screen w-full md:w-[75%] lg:w-[60%] bg-background border-l border-border z-50 flex flex-col justify-between shadow-xl">
            {/* Drawer Header */}
            <div className="border-b border-border p-5 flex items-center justify-between gap-4 bg-card">
              <div className="min-w-0">
                <h2 className="font-medium text-lg text-foreground truncate">
                  {reviewSession.topic}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {reviewSession.difficulty} track &middot; {formatDate(reviewSession.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={closeReview}
                aria-label="Close review drawer"
                className="h-8 w-8 rounded-lg bg-muted hover:bg-neutral-200 dark:hover:bg-neutral-800 text-muted-foreground hover:text-foreground inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>

            {/* Drawer Scroll Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Score Summary Banner */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 bg-card p-5 rounded-xl border border-border">
                <div className="flex flex-col items-center justify-center text-center sm:border-r border-border sm:pr-4">
                  <span className="text-xs font-medium text-muted-foreground mb-1">
                    Overall score
                  </span>
                  {reviewEvalFailed ? (
                    <span className="px-2.5 py-1 rounded border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs font-medium mt-1">
                      Evaluation unavailable
                    </span>
                  ) : (
                    <div className="text-4xl font-medium tabular-nums text-foreground flex items-baseline gap-1">
                      {reviewSession.overallScore.toFixed(1)}
                      <span className="text-sm font-normal text-muted-foreground">/10</span>
                    </div>
                  )}
                </div>
                <div className="sm:col-span-2 space-y-1 flex flex-col justify-center">
                  <span className="text-xs font-medium text-foreground">
                    Evaluation summary
                  </span>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {reviewEvalFailed
                      ? reviewSession.report?.error ||
                        "Structured grading failed to parse for this session. Transcript logs remain available below."
                      : "Compiled across six engineering dimensions from the recorded candidate responses and follow-up turns."}
                  </p>
                </div>
              </div>

              {/* Share & Export Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-card border border-border text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
                    <span className="font-medium text-foreground">Public sharing</span>
                    <button
                      type="button"
                      onClick={togglePublicVisibility}
                      disabled={togglingPublic}
                      aria-label={reviewSession.isPublic ? "Disable public sharing" : "Enable public sharing"}
                      className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer flex items-center ${
                        reviewSession.isPublic
                          ? "bg-indigo-600 justify-end"
                          : "bg-neutral-300 dark:bg-neutral-700 justify-start"
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white" />
                    </button>
                  </div>

                  {reviewSession.isPublic && (
                    <button
                      type="button"
                      onClick={copyShareLink}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-muted border border-border text-foreground hover:bg-neutral-200 dark:hover:bg-neutral-800 transition-colors cursor-pointer font-medium"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" strokeWidth={1.5} aria-hidden="true" />
                          Copied link
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                          Copy share link
                        </>
                      )}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => window.open(`/session/${reviewSession.id}/print`, "_blank")}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-muted border border-border hover:bg-neutral-200 dark:hover:bg-neutral-800 text-foreground transition-colors cursor-pointer font-medium"
                >
                  <Printer className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                  Export printable report
                </button>
              </div>

              {/* Tabs */}
              <DrawerTabs
                scorecard={
                  reviewEvalFailed ? (
                    <Card className="bg-card border-amber-500/30 p-6 text-center space-y-2">
                      <AlertTriangle
                        className="w-5 h-5 text-amber-600 dark:text-amber-400 mx-auto"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <p className="text-sm font-medium text-foreground">
                        Scorecard could not be generated
                      </p>
                      <p className="text-xs text-muted-foreground">
                        The judge output for this session failed validation. Switch to the transcript tab to inspect every turn.
                      </p>
                    </Card>
                  ) : (
                    <div className="space-y-6">
                      {/* Dimension Breakdown */}
                      <Card className="bg-card border-border p-5 space-y-4">
                        <h3 className="text-sm font-medium text-foreground">Dimension breakdown</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                          {Object.entries(reviewSession.report?.dimensionScores || {}).map(
                            ([dim, score]: [string, any]) => {
                              const displayName = dim
                                .replace(/([A-Z])/g, " $1")
                                .replace(/^./, (str) => str.toUpperCase());

                              const numScore = Number(score) || 0;
                              let barColor = "bg-rose-500";
                              if (numScore >= 8) barColor = "bg-emerald-500";
                              else if (numScore >= 6) barColor = "bg-indigo-500";

                              return (
                                <div key={dim} className="space-y-1.5">
                                  <div className="flex justify-between text-xs">
                                    <span className="text-muted-foreground">{displayName}</span>
                                    <span className="text-foreground font-medium tabular-nums">
                                      {numScore}/10
                                    </span>
                                  </div>
                                  <div className="w-full bg-muted h-1.5 rounded-sm overflow-hidden">
                                    <div
                                      className={`h-full rounded-sm ${barColor}`}
                                      style={{
                                        width: `${Math.min(100, Math.max(0, numScore * 10))}%`,
                                      }}
                                    />
                                  </div>
                                </div>
                              );
                            }
                          )}
                        </div>
                      </Card>

                      {/* Strengths & Gaps */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Card className="p-4 bg-card border-border space-y-3">
                          <h3 className="text-sm font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                            Core strengths
                          </h3>
                          <ul className="space-y-2 text-xs text-foreground/90">
                            {(reviewSession.report?.strengths || []).map(
                              (strength: string, i: number) => (
                                <li key={i} className="flex items-start gap-2 leading-relaxed">
                                  <span
                                    className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>{strength}</span>
                                </li>
                              )
                            )}
                          </ul>
                        </Card>

                        <Card className="p-4 bg-card border-border space-y-3">
                          <h3 className="text-sm font-medium text-rose-700 dark:text-rose-400 flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                            Focus gaps
                          </h3>
                          <ul className="space-y-2 text-xs text-foreground/90">
                            {(reviewSession.report?.gaps || []).map((gap: string, i: number) => (
                              <li key={i} className="flex items-start gap-2 leading-relaxed">
                                <span
                                  className="w-1.5 h-1.5 rounded-full bg-rose-500 mt-1.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>{gap}</span>
                              </li>
                            ))}
                          </ul>
                        </Card>
                      </div>

                      {/* Suggestions */}
                      <Card className="p-5 bg-card border-border space-y-3">
                        <h3 className="text-sm font-medium text-foreground flex items-center gap-2">
                          <Lightbulb
                            className="w-4 h-4 text-indigo-600 dark:text-indigo-400"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          Study recommendations
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {(reviewSession.report?.suggestions || []).map(
                            (sugg: string, i: number) => (
                              <div
                                key={i}
                                className="p-3 rounded-lg bg-muted/60 border border-border text-xs leading-relaxed text-foreground/90"
                              >
                                {sugg}
                              </div>
                            )
                          )}
                        </div>
                      </Card>

                      {/* Uncovered Topics */}
                      {reviewSession.report?.topicsNotCovered &&
                        reviewSession.report.topicsNotCovered.length > 0 && (
                          <div className="space-y-2">
                            <h3 className="text-xs font-medium text-muted-foreground">
                              Topics left uncovered
                            </h3>
                            <div className="flex flex-wrap gap-2">
                              {reviewSession.report.topicsNotCovered.map((t: string, i: number) => (
                                <span
                                  key={i}
                                  className="px-2.5 py-1 rounded-md bg-muted border border-border text-xs text-muted-foreground font-medium"
                                >
                                  {t}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                    </div>
                  )
                }
                transcript={
                  <div className="space-y-4">
                    {loadingReview ? (
                      <div className="flex flex-col items-center justify-center py-12 gap-2">
                        <Loader2
                          className="w-5 h-5 animate-spin text-indigo-500"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span className="text-xs text-muted-foreground">Loading transcript</span>
                      </div>
                    ) : reviewMessages.length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-6">
                        No conversation turns recorded.
                      </p>
                    ) : (
                      <div className="space-y-4 max-h-[500px] overflow-y-auto pr-1">
                        {reviewMessages.map((message) => {
                          const isAI = message.role === "assistant";
                          return (
                            <div
                              key={message.id}
                              className={`flex w-full ${isAI ? "justify-start" : "justify-end"}`}
                            >
                              <div
                                className={`max-w-[90%] px-4 py-3 rounded-xl border leading-relaxed text-xs ${
                                  isAI
                                    ? "bg-card border-border text-foreground"
                                    : "bg-indigo-600 border-indigo-700 text-white"
                                }`}
                              >
                                {message.content.split("\n").map((para: string, idx: number) => (
                                  <p key={idx} className={para.trim() === "" ? "h-2" : "mb-1 last:mb-0"}>
                                    {para}
                                  </p>
                                ))}

                                {!isAI &&
                                  message.answerScore !== null &&
                                  message.answerScore !== undefined && (
                                    <div className="mt-2.5 flex flex-col gap-1 pt-2 border-t border-indigo-500/40 text-xs">
                                      <div className="flex items-center gap-2">
                                        <span className="text-indigo-100 font-medium">
                                          Turn score:
                                        </span>
                                        <span className="px-1.5 py-0.5 rounded bg-indigo-950/40 border border-indigo-400/30 font-medium tabular-nums text-white">
                                          {message.answerScore}/10
                                        </span>
                                      </div>
                                      {message.feedback && (
                                        <p className="text-indigo-50/95 leading-relaxed">
                                          {message.feedback}
                                        </p>
                                      )}
                                    </div>
                                  )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                }
              />
            </div>

            {/* Drawer Footer */}
            <div className="border-t border-border p-4 bg-card flex justify-end">
              <button
                type="button"
                onClick={closeReview}
                className="h-9 px-4 rounded-lg bg-muted border border-border hover:bg-neutral-200 dark:hover:bg-neutral-800 text-xs font-medium text-foreground cursor-pointer transition-colors"
              >
                Close review
              </button>
            </div>
          </div>
        </>
      )}

      {/* Delete Confirmation Modal */}
      {deleteSessionId && (
        <>
          <div
            onClick={() => setDeleteSessionId(null)}
            className="fixed inset-0 bg-black/60 z-[100] cursor-pointer"
          />
          <div className="fixed inset-0 m-auto w-full max-w-sm h-fit bg-card border border-border p-6 rounded-xl z-[110] space-y-5 shadow-xl">
            <div className="space-y-1.5">
              <h2 className="text-base font-medium text-foreground">Delete session</h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                This permanently removes the session scorecard and transcript and updates your track averages.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteSessionId(null)}
                disabled={isDeleting}
                className="h-9 px-4 rounded-lg bg-muted border border-border hover:bg-neutral-200 dark:hover:bg-neutral-800 text-xs font-medium text-foreground transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={isDeleting}
                className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-medium text-white transition-colors cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {isDeleting ? (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <Trash2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                )}
                Delete
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function DrawerTabs({
  scorecard,
  transcript,
}: {
  scorecard: React.ReactNode;
  transcript: React.ReactNode;
}) {
  const [activeTab, setActiveTab] = useState<"scorecard" | "transcript">("scorecard");

  return (
    <div className="space-y-5">
      <div className="flex border-b border-border">
        <button
          type="button"
          onClick={() => setActiveTab("scorecard")}
          className={`flex-1 py-2.5 text-center text-xs font-medium transition-colors border-b-2 cursor-pointer ${
            activeTab === "scorecard"
              ? "text-foreground border-indigo-600 dark:border-indigo-400"
              : "text-muted-foreground border-transparent hover:text-foreground"
          }`}
        >
          Scorecard
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("transcript")}
          className={`flex-1 py-2.5 text-center text-xs font-medium transition-colors border-b-2 cursor-pointer ${
            activeTab === "transcript"
              ? "text-foreground border-indigo-600 dark:border-indigo-400"
              : "text-muted-foreground border-transparent hover:text-foreground"
          }`}
        >
          Transcript
        </button>
      </div>
      <div>{activeTab === "scorecard" ? scorecard : transcript}</div>
    </div>
  );
}

export default function HistoryPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-500" strokeWidth={1.5} aria-hidden="true" />
          <p className="text-muted-foreground text-sm">Loading session history</p>
        </div>
      }
    >
      <HistoryContent />
    </React.Suspense>
  );
}
