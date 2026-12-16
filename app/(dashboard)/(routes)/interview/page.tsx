"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useChat } from "@ai-sdk/react";
import { TextStreamChatTransport } from "ai";
import {
  Send,
  Timer,
  ChevronLeft,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Lightbulb,
  ArrowRight,
} from "lucide-react";
import { useInterviewStore } from "@/lib/store/interview-store";

export default function InterviewPage() {
  const router = useRouter();
  const {
    activeSessionId,
    topic,
    difficulty,
    mode,
    subTopic,
    durationSeconds,
    timerActive,
    setTimerActive,
    incrementDuration,
    endSession,
    resetSession,
    startSession,
  } = useInterviewStore();

  const [loadingHistory, setLoadingHistory] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [report, setReport] = useState<any>(null);
  const [input, setInput] = useState("");

  const scrollRef = useRef<HTMLDivElement>(null);

  const transport = React.useMemo(() => {
    let customPersona = "";
    if (typeof window !== "undefined") {
      customPersona = localStorage.getItem("conquer_pref_persona") || "";
    }
    return new TextStreamChatTransport({
      api: "/api/interview",
      body: {
        sessionId: activeSessionId,
        customPersona,
      },
    });
  }, [activeSessionId]);

  const triggerAnswerScoring = async (turnNumber: number) => {
    try {
      const res = await fetch("/api/interview/score", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: activeSessionId, turnNumber }),
      });
      if (res.ok) {
        const data = await res.json();
        setMessages((prev) =>
          prev.map((msg, idx) => {
            if (idx === turnNumber - 1) {
              return {
                ...msg,
                score: data.score,
                feedback: data.feedback,
              };
            }
            return msg;
          })
        );
      }
    } catch (e) {
      console.error("Failed to score answer:", e);
    }
  };

  const { messages, sendMessage, status, setMessages } = useChat({
    transport,
    onFinish: () => {
      scrollToBottom();

      const lastMsg = messages[messages.length - 1];
      if (lastMsg && getMessageContent(lastMsg).includes("[LIMIT_REACHED]")) {
        setTimeout(() => {
          handleEndInterview();
        }, 800);
        return;
      }

      const userTurnNumber = messages.length - 1;
      if (userTurnNumber > 0) {
        triggerAnswerScoring(userTurnNumber);
      }
    },
  });

  const isLoading = status === "streaming" || status === "submitted";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    sendMessage({
      text: input,
    });
    setInput("");
  };

  useEffect(() => {
    const initialize = async () => {
      let currentSessionId = activeSessionId;

      if (!currentSessionId) {
        try {
          const res = await fetch("/api/sessions");
          if (res.ok) {
            const sessions = await res.json();
            const active = sessions.find((s: any) => s.status === "ACTIVE");
            if (active) {
              startSession(active.id, active.topic, active.difficulty, active.mode, active.subTopic);
              currentSessionId = active.id;
            } else {
              router.push("/dashboard");
              return;
            }
          } else {
            router.push("/dashboard");
            return;
          }
        } catch (e) {
          console.error("Failed to restore session:", e);
          router.push("/dashboard");
          return;
        }
      }

      try {
        const historyRes = await fetch(`/api/interview?sessionId=${currentSessionId}`);
        if (historyRes.ok) {
          const pastMsgs = await historyRes.json();
          setMessages(
            pastMsgs.map((m: any) => ({
              id: String(m.id),
              role: m.role as "system" | "user" | "assistant",
              content: m.content,
              parts: [{ type: "text" as const, text: m.content }],
              score: m.answerScore !== null ? m.answerScore : undefined,
              feedback: m.feedback !== null ? m.feedback : undefined,
            }))
          );
        }
      } catch (e) {
        console.error("Failed to load message history:", e);
      } finally {
        setLoadingHistory(false);
      }
    };

    initialize();
  }, [activeSessionId, startSession, router, setMessages]);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, "0");
    const s = (secs % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const handleEndInterview = useCallback(async () => {
    if (!activeSessionId) return;
    setTimerActive(false);
    setEvaluating(true);

    try {
      const response = await fetch("/api/interview/end", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sessionId: activeSessionId,
          durationSeconds: durationSeconds,
        }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        throw new Error(errBody?.error || "Failed to evaluate interview");
      }

      const updatedSession = await response.json();
      setReport(updatedSession.report);
      endSession("COMPLETED");
    } catch (error) {
      console.error("Failed to evaluate interview:", error);
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Evaluation request failed. Please try again.";
      alert(message);
      setTimerActive(true);
    } finally {
      setEvaluating(false);
    }
  }, [activeSessionId, durationSeconds, endSession, setTimerActive]);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (timerActive) {
      interval = setInterval(() => {
        incrementDuration();
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [timerActive, incrementDuration]);

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  const scrollToBottom = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  };

  const handleBackToDashboard = () => {
    resetSession();
    router.push("/dashboard");
  };

  if (loadingHistory) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-500" strokeWidth={1.5} aria-hidden="true" />
        <p className="text-muted-foreground text-sm">Loading interview workspace</p>
      </div>
    );
  }

  // Scorecard / Evaluation State
  if (report) {
    const evalFailed = Boolean(report.evaluationFailed) || report.overallScore === null || report.overallScore === undefined;

    if (evalFailed) {
      return (
        <div className="max-w-2xl mx-auto px-6 py-12 space-y-6">
          <button
            type="button"
            onClick={handleBackToDashboard}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            Back to dashboard
          </button>

          <CardContainer className="bg-card p-8 text-center space-y-4 border-amber-500/30">
            <AlertTriangle
              className="w-6 h-6 text-amber-600 dark:text-amber-400 mx-auto"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <div className="space-y-1.5">
              <h1 className="text-xl font-medium text-foreground">Evaluation unavailable</h1>
              <p className="text-sm text-muted-foreground">
                {report.error || "Structured grading feedback could not be generated for this session."}
              </p>
            </div>
            <button
              type="button"
              onClick={handleEndInterview}
              disabled={evaluating}
              className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-white text-white dark:text-neutral-950 text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer"
            >
              {evaluating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
                  Retrying evaluation
                </>
              ) : (
                "Retry evaluation"
              )}
            </button>
          </CardContainer>
        </div>
      );
    }

    const dimScores = report.dimensionScores || {};
    const overallScore = Number(report.overallScore);

    return (
      <div className="max-w-4xl mx-auto px-6 py-8 space-y-8 pb-24">
        <button
          type="button"
          onClick={handleBackToDashboard}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          Back to dashboard
        </button>

        {/* Evaluation Header */}
        <div className="border-b border-border pb-6 space-y-1">
          <h1 className="text-2xl md:text-3xl font-medium tracking-[-0.02em] text-foreground">
            Interview scorecard
          </h1>
          <p className="text-muted-foreground text-sm tabular-nums">
            {topic} &middot; {difficulty} &middot; {formatTime(durationSeconds)}
          </p>
        </div>

        {/* Hero Score Grid */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          <CardContainer className="bg-card p-6 flex flex-col justify-between md:col-span-4">
            <span className="text-xs font-medium text-muted-foreground">Overall score</span>
            <div className="py-4 flex items-baseline gap-1">
              <span className="text-5xl font-medium tabular-nums text-foreground">
                {Number.isFinite(overallScore) ? overallScore.toFixed(1) : "0.0"}
              </span>
              <span className="text-base text-muted-foreground tabular-nums">/ 10</span>
            </div>
            <span className="text-xs text-muted-foreground">
              Weighted across six engineering criteria
            </span>
          </CardContainer>

          <CardContainer className="bg-card p-6 md:col-span-8 space-y-4">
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
          </CardContainer>
        </div>

        {/* Strengths & Gaps */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <CardContainer className="bg-card p-6 space-y-3">
            <h2 className="text-sm font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              Key strengths
            </h2>
            <ul className="space-y-2.5">
              {(report.strengths || []).map((strength: string, i: number) => (
                <li key={i} className="text-sm text-foreground/90 flex items-start gap-2.5 leading-relaxed">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-2 shrink-0" aria-hidden="true" />
                  <span>{strength}</span>
                </li>
              ))}
            </ul>
          </CardContainer>

          <CardContainer className="bg-card p-6 space-y-3">
            <h2 className="text-sm font-medium text-rose-700 dark:text-rose-400 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              Gap areas
            </h2>
            <ul className="space-y-2.5">
              {(report.gaps || []).map((gap: string, i: number) => (
                <li key={i} className="text-sm text-foreground/90 flex items-start gap-2.5 leading-relaxed">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 mt-2 shrink-0" aria-hidden="true" />
                  <span>{gap}</span>
                </li>
              ))}
            </ul>
          </CardContainer>
        </div>

        {/* Concrete Suggestions */}
        <CardContainer className="bg-card p-6 space-y-3">
          <h2 className="text-sm font-medium text-foreground flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-indigo-600 dark:text-indigo-400" strokeWidth={1.5} aria-hidden="true" />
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
        </CardContainer>

        {/* Topics Not Covered */}
        {report.topicsNotCovered && report.topicsNotCovered.length > 0 && (
          <CardContainer className="bg-card p-6 space-y-3">
            <h2 className="text-sm font-medium text-foreground">Topics worth reviewing</h2>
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
          </CardContainer>
        )}

        {/* Back Button */}
        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={handleBackToDashboard}
            className="h-10 px-5 rounded-lg bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-white text-white dark:text-neutral-950 text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            Finish and return
            <ArrowRight className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  // Active Chat Console
  return (
    <div className="flex flex-col h-[calc(100vh-56px)] relative bg-background">
      {/* Evaluating Modal */}
      {evaluating && (
        <div className="absolute inset-0 bg-background/85 backdrop-blur-sm z-50 flex flex-col items-center justify-center gap-3 px-4 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-500" strokeWidth={1.5} aria-hidden="true" />
          <h2 className="text-base font-medium text-foreground">Evaluating interview</h2>
          <p className="text-muted-foreground text-sm max-w-xs leading-relaxed">
            Analyzing the full transcript against the six-dimension engineering rubric.
          </p>
        </div>
      )}

      {/* Console Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-6 py-3 bg-card shrink-0">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-sm font-medium text-foreground truncate">{topic}</h1>
            {mode && mode !== "STANDARD" && (
              <span className="px-2 py-0.5 rounded border border-border bg-muted text-xs font-medium text-muted-foreground shrink-0">
                {mode === "QUICK_FIRE"
                  ? "Quick fire"
                  : mode === "DEEP_DIVE"
                  ? `Deep dive: ${subTopic || ""}`
                  : "Weakness trainer"}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">{difficulty} track</p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-border bg-muted text-foreground text-xs font-medium tabular-nums">
            <Timer className="w-4 h-4 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
            {formatTime(durationSeconds)}
          </div>
          <button
            type="button"
            onClick={handleEndInterview}
            className="h-8 px-3.5 rounded-lg border border-rose-500/30 text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-medium transition-colors cursor-pointer"
          >
            End and evaluate
          </button>
        </div>
      </div>

      {/* Transcript Scroll */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-6 py-6 space-y-4">
        {messages
          .filter((m) => m.role !== "system" && getMessageContent(m) !== "[LIMIT_REACHED]")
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
                      : "bg-indigo-600 border-indigo-700 text-white"
                  }`}
                >
                  {getMessageContent(message)
                    .split("\n")
                    .map((para: string, i: number) => (
                      <p key={i} className={para.trim() === "" ? "h-3" : "mb-2 last:mb-0"}>
                        {para}
                      </p>
                    ))}

                  {!isAI && (message as any).score !== undefined && (message as any).score !== null && (
                    <div className="mt-3 flex flex-col gap-1.5 pt-2.5 border-t border-indigo-500/40 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-indigo-100 font-medium">Turn score:</span>
                        <span className="px-2 py-0.5 rounded bg-indigo-950/40 border border-indigo-400/30 font-medium tabular-nums text-white">
                          {(message as any).score}/10
                        </span>
                      </div>
                      {(message as any).feedback && (
                        <p className="text-indigo-50/95 leading-relaxed">
                          {(message as any).feedback}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

        {isLoading && messages[messages.length - 1]?.role === "user" && (
          <div className="flex w-full justify-start">
            <div className="max-w-[85%] px-4 py-3 rounded-xl bg-card border border-border flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-500" strokeWidth={1.5} aria-hidden="true" />
              <span className="text-xs text-muted-foreground">Interviewer is responding</span>
            </div>
          </div>
        )}
      </div>

      {/* Reply Input */}
      <div className="p-4 border-t border-border bg-card shrink-0">
        <form onSubmit={handleSubmit} className="max-w-4xl mx-auto flex items-end gap-3">
          <div className="flex-1 min-w-0">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isLoading}
              rows={2}
              placeholder="Write your technical response (Shift+Enter for newline)"
              className="w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50 resize-none"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (input.trim() && !isLoading) {
                    const fakeEvent = { preventDefault: () => {} } as React.FormEvent<HTMLFormElement>;
                    handleSubmit(fakeEvent);
                  }
                }
              }}
            />
          </div>
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            aria-label="Send response"
            className={`h-10 w-10 rounded-lg inline-flex items-center justify-center transition-colors shrink-0 ${
              input.trim() && !isLoading
                ? "bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-white text-white dark:text-neutral-950 cursor-pointer"
                : "bg-muted text-muted-foreground cursor-not-allowed"
            }`}
          >
            <Send className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </form>
        <div className="max-w-4xl mx-auto flex justify-between text-xs text-muted-foreground pt-1.5">
          <span>Enter to submit</span>
          <span>Include complexity and trade-offs where applicable</span>
        </div>
      </div>
    </div>
  );
}

function CardContainer({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-border ${className}`}>{children}</div>;
}

function getMessageContent(message: any): string {
  if (typeof message.content === "string" && message.content) {
    return message.content;
  }
  if (Array.isArray(message.parts)) {
    return message.parts
      .filter((part: any) => part.type === "text")
      .map((part: any) => part.text)
      .join("");
  }
  return "";
}
