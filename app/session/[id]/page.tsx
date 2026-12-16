import React from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { sessions, messages } from "@/lib/db/schema";
import { eq, asc } from "drizzle-orm";
import {
  CheckCircle2,
  AlertTriangle,
  Lightbulb,
  BookOpen,
  MessageSquareCode,
  ShieldAlert,
} from "lucide-react";

export const revalidate = 0;

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function PublicSessionPage({ params }: PageProps) {
  const { id } = await params;

  if (!id) {
    return notFound();
  }

  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, id));

  if (!session) {
    return notFound();
  }

  if (!session.isPublic) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background px-6 text-center space-y-3">
        <div className="w-11 h-11 rounded-full bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 flex items-center justify-center">
          <ShieldAlert className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
        </div>
        <h1 className="text-xl font-medium text-foreground">Private session</h1>
        <p className="text-muted-foreground text-sm max-w-sm leading-relaxed">
          This mock interview evaluation is private. If you own this session, enable public sharing in your session history.
        </p>
      </div>
    );
  }

  const history = await db
    .select()
    .from(messages)
    .where(eq(messages.sessionId, id))
    .orderBy(asc(messages.createdAt));

  const report: any = session.report || {};
  const dimScores = report.dimensionScores || {};
  const evaluationFailed =
    session.overallScore === null ||
    session.overallScore === undefined ||
    Boolean(report.evaluationFailed);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, "0");
    const s = (secs % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  return (
    <div className="min-h-screen bg-background text-foreground py-10 px-6">
      <div className="max-w-4xl mx-auto space-y-8 pb-20">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <span className="text-base font-semibold tracking-tight text-foreground">Conquer</span>
          <span className="px-2.5 py-1 rounded-md bg-card border border-border text-xs text-muted-foreground font-medium">
            Shared evaluation report
          </span>
        </div>

        {/* Evaluation Header */}
        <div className="space-y-1.5">
          <h1 className="text-2xl md:text-3xl font-medium tracking-[-0.02em] text-foreground">
            Interview evaluation
          </h1>
          <p className="text-muted-foreground text-sm tabular-nums">
            <span className="text-foreground font-medium">{session.topic}</span> &middot;{" "}
            {session.difficulty} &middot; {formatTime(session.durationSeconds)}
          </p>
        </div>

        {/* Score Summary Grid */}
        {evaluationFailed ? (
          <div className="bg-card p-6 rounded-xl border border-amber-500/30 flex items-start gap-3">
            <AlertTriangle
              className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-medium text-foreground">Evaluation unavailable</h2>
                <span className="px-2 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs font-medium">
                  Unavailable
                </span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {report.error ||
                  "The grading summary could not be parsed for this session. The session transcript remains available below."}
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="bg-card p-6 rounded-xl border border-border flex flex-col justify-between md:col-span-4">
              <span className="text-xs font-medium text-muted-foreground">Overall score</span>
              <div className="py-4 flex items-baseline gap-1">
                <span className="text-5xl font-medium tabular-nums text-foreground">
                  {session.overallScore!.toFixed(1)}
                </span>
                <span className="text-base text-muted-foreground tabular-nums">/ 10</span>
              </div>
              <span className="text-xs text-muted-foreground">
                Weighted across six engineering criteria
              </span>
            </div>

            <div className="bg-card p-6 rounded-xl border border-border md:col-span-8 space-y-4">
              <h2 className="text-sm font-medium text-foreground">Dimension breakdown</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {Object.entries(dimScores).map(([dim, score]: [string, any]) => {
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
                          style={{ width: `${Math.min(100, Math.max(0, numScore * 10))}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Strengths & Gaps */}
        {!evaluationFailed && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-card p-6 rounded-xl border border-border space-y-3">
                <h2 className="text-sm font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                  Key strengths
                </h2>
                <ul className="space-y-2.5">
                  {(report.strengths || []).map((strength: string, i: number) => (
                    <li
                      key={i}
                      className="text-sm text-foreground/90 flex items-start gap-2.5 leading-relaxed"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-2 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{strength}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="bg-card p-6 rounded-xl border border-border space-y-3">
                <h2 className="text-sm font-medium text-rose-700 dark:text-rose-400 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                  Gap areas
                </h2>
                <ul className="space-y-2.5">
                  {(report.gaps || []).map((gap: string, i: number) => (
                    <li
                      key={i}
                      className="text-sm text-foreground/90 flex items-start gap-2.5 leading-relaxed"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-rose-500 mt-2 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{gap}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="bg-card p-6 rounded-xl border border-border space-y-3">
              <h2 className="text-sm font-medium text-foreground flex items-center gap-2">
                <Lightbulb
                  className="w-4 h-4 text-indigo-600 dark:text-indigo-400"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                Concrete suggestions
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(report.suggestions || []).map((sugg: string, i: number) => (
                  <div
                    key={i}
                    className="p-3.5 rounded-lg bg-muted/60 border border-border text-sm leading-relaxed text-foreground/90"
                  >
                    {sugg}
                  </div>
                ))}
              </div>
            </div>

            {report.topicsNotCovered && report.topicsNotCovered.length > 0 && (
              <div className="bg-card p-6 rounded-xl border border-border space-y-3">
                <h2 className="text-sm font-medium text-foreground flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
                  Recommended topics to review
                </h2>
                <div className="flex flex-wrap gap-2">
                  {report.topicsNotCovered.map((topicTag: string, i: number) => (
                    <span
                      key={i}
                      className="px-2.5 py-1 rounded-md bg-muted border border-border text-xs text-muted-foreground font-medium"
                    >
                      {topicTag}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* Chat Transcript */}
        <div className="space-y-4">
          <h2 className="text-sm font-medium text-foreground flex items-center gap-2 border-b border-border pb-3">
            <MessageSquareCode
              className="w-4 h-4 text-muted-foreground"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            Session transcript
          </h2>
          <div className="space-y-3">
            {history
              .filter((m) => m.role !== "system")
              .map((message) => {
                const isAI = message.role === "assistant";
                return (
                  <div
                    key={message.id}
                    className={`flex w-full ${isAI ? "justify-start" : "justify-end"}`}
                  >
                    <div
                      className={`max-w-[85%] md:max-w-[75%] px-4 py-3.5 rounded-xl border leading-relaxed text-sm ${
                        isAI
                          ? "bg-card border-border text-foreground"
                          : "bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800/50 text-foreground"
                      }`}
                    >
                      {message.content.split("\n").map((para, i) => (
                        <p key={i} className={para.trim() === "" ? "h-3" : "mb-2 last:mb-0"}>
                          {para}
                        </p>
                      ))}

                      {!isAI && message.answerScore !== null && (
                        <div className="mt-3 flex flex-col gap-1.5 pt-2.5 border-t border-border text-xs">
                          <div className="flex items-center gap-2">
                            <span className="text-muted-foreground font-medium">Turn score:</span>
                            <span
                              className={`px-2 py-0.5 rounded border font-medium tabular-nums ${
                                message.answerScore >= 8
                                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25"
                                  : message.answerScore >= 6
                                  ? "bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/25"
                                  : "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/25"
                              }`}
                            >
                              {message.answerScore}/10
                            </span>
                          </div>
                          {message.feedback && (
                            <p className="text-muted-foreground leading-relaxed">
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
        </div>

        {/* Footer */}
        <div className="text-center pt-6 border-t border-border text-xs text-muted-foreground">
          Prepared with Conquer
        </div>
      </div>
    </div>
  );
}
