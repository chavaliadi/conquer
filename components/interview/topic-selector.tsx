"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Code2,
  Server,
  Users,
  Laptop,
  Loader2,
  FileText,
  ShieldCheck,
  Brain,
  AlarmClock,
  Layers,
  Target,
  Lock,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { useInterviewStore } from "@/lib/store/interview-store";

const topics = [
  {
    id: "ds_algo",
    name: "Data Structures & Algorithms",
    description: "Algorithmic problems, complexity analysis, and data structure trade-offs.",
    icon: Code2,
  },
  {
    id: "system_design",
    name: "System Design",
    description: "Distributed architecture, scaling bottlenecks, storage choices, and consistency.",
    icon: Server,
  },
  {
    id: "behavioral",
    name: "Behavioral",
    description: "STAR format scenarios, engineering ownership, conflict resolution, and outcomes.",
    icon: Users,
  },
  {
    id: "frontend_backend",
    name: "Frontend/Backend",
    description: "API design, browser rendering, caching, security, and production reliability.",
    icon: Laptop,
  },
];

const difficulties = ["Easy", "Medium", "Hard"];

export default function TopicSelector() {
  const router = useRouter();
  const startSession = useInterviewStore((state) => state.startSession);

  const [selectedTopic, setSelectedTopic] = useState("");
  const [selectedDifficulty, setSelectedDifficulty] = useState("Medium");
  const [selectedMode, setSelectedMode] = useState<
    "STANDARD" | "QUICK_FIRE" | "DEEP_DIVE" | "WEAKNESS_TRAINER"
  >("STANDARD");
  const [subTopic, setSubTopic] = useState("");
  const [loading, setLoading] = useState(false);
  const [hasResume, setHasResume] = useState(false);
  const [userProgress, setUserProgress] = useState<any[]>([]);

  useEffect(() => {
    const checkResume = async () => {
      try {
        const res = await fetch("/api/resume/upload");
        if (res.ok) {
          const data = await res.json();
          setHasResume(data.hasResume);
        }
      } catch {
        // Silent fail
      }
    };

    const fetchProgress = async () => {
      try {
        const res = await fetch("/api/progress");
        if (res.ok) {
          const data = await res.json();
          setUserProgress(data);
        }
      } catch {
        // Silent fail
      }
    };

    checkResume();
    fetchProgress();
  }, []);

  const currentProgress = userProgress.find(
    (p) => p.topic.toLowerCase() === selectedTopic.toLowerCase()
  );
  const hasWeakAreas =
    currentProgress &&
    currentProgress.weakAreas &&
    currentProgress.weakAreas.length > 0;

  useEffect(() => {
    if (selectedTopic) {
      const trackProgress = userProgress.find(
        (p) => p.topic.toLowerCase() === selectedTopic.toLowerCase()
      );
      const trackHasWeakAreas =
        trackProgress &&
        trackProgress.weakAreas &&
        trackProgress.weakAreas.length > 0;
      if (selectedMode === "WEAKNESS_TRAINER" && !trackHasWeakAreas) {
        setSelectedMode("STANDARD");
      }
    }
  }, [selectedTopic, userProgress, selectedMode]);

  const handleStart = async () => {
    if (!selectedTopic) return;
    if (selectedMode === "DEEP_DIVE" && !subTopic.trim()) return;
    setLoading(true);

    try {
      const response = await fetch("/api/sessions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          topic: selectedTopic,
          difficulty: selectedDifficulty,
          mode: selectedMode,
          subTopic: selectedMode === "DEEP_DIVE" ? subTopic.trim() : null,
        }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        throw new Error(errBody?.error || "Failed to create session");
      }

      const session = await response.json();
      startSession(
        session.id,
        session.topic,
        session.difficulty,
        session.mode,
        session.subTopic
      );
      router.push("/interview");
    } catch (error) {
      console.error("Failed to start session:", error);
      setLoading(false);
    }
  };

  const modes = [
    {
      id: "STANDARD",
      name: "Standard",
      description: "Full-length mock interview with adaptively paced follow-ups.",
      icon: Brain,
      unlocked: true,
    },
    {
      id: "QUICK_FIRE",
      name: "Quick Fire",
      description: "10-turn rapid technical drill using the fast model tier.",
      icon: AlarmClock,
      unlocked: true,
    },
    {
      id: "DEEP_DIVE",
      name: "Deep Dive",
      description: "Concentrated questioning on a single engineering sub-topic.",
      icon: Layers,
      unlocked: true,
    },
    {
      id: "WEAKNESS_TRAINER",
      name: "Weakness Trainer",
      description: "Focuses on weak areas recorded from past sessions in this track.",
      icon: Target,
      unlocked: !!selectedTopic && hasWeakAreas,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Resume-Aware Status */}
      {hasResume ? (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
          <ShieldCheck
            className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
            <span className="font-medium">Resume-aware mode active</span> &mdash; questions will reference your uploaded PDF background.
          </p>
        </div>
      ) : (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-muted/60 border border-dashed border-border">
          <FileText
            className="w-4 h-4 text-muted-foreground shrink-0"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <p className="text-xs text-muted-foreground leading-relaxed">
            Upload a PDF in{" "}
            <Link
              href="/resume"
              className="text-indigo-600 dark:text-indigo-400 font-medium hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors underline underline-offset-2"
            >
              Resume Manager
            </Link>{" "}
            to tailor interviews to your projects.
          </p>
        </div>
      )}

      {/* Step 1: Track */}
      <div className="space-y-3">
        <h2 className="text-sm font-medium text-foreground">1. Select interview track</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {topics.map((topic) => {
            const Icon = topic.icon;
            const isSelected = selectedTopic === topic.name;

            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => setSelectedTopic(topic.name)}
                className="text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
              >
                <Card
                  className={`p-5 flex items-start gap-4 border transition-colors h-full ${
                    isSelected
                      ? "border-indigo-600 dark:border-indigo-400 bg-indigo-500/5"
                      : "border-border bg-card hover:border-neutral-400 dark:hover:border-neutral-700"
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? "border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                        : "border-border bg-muted text-muted-foreground"
                    }`}
                  >
                    <Icon className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <h3 className="text-sm font-medium text-foreground">{topic.name}</h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {topic.description}
                    </p>
                  </div>
                </Card>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Difficulty */}
      <div className="space-y-3">
        <h2 className="text-sm font-medium text-foreground">2. Choose difficulty</h2>
        <div className="flex flex-wrap gap-3">
          {difficulties.map((diff) => {
            const isSelected = selectedDifficulty === diff;
            return (
              <button
                key={diff}
                type="button"
                onClick={() => setSelectedDifficulty(diff)}
                disabled={loading}
                className={`h-9 px-5 rounded-lg text-sm font-medium border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  isSelected
                    ? "border-indigo-600 dark:border-indigo-400 bg-indigo-600 dark:bg-indigo-500 text-white"
                    : "border-border bg-card text-muted-foreground hover:text-foreground hover:border-neutral-400 dark:hover:border-neutral-700"
                }`}
              >
                {diff}
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 3: Mode */}
      <div className="space-y-3">
        <h2 className="text-sm font-medium text-foreground">3. Choose session mode</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {modes.map((modeItem) => {
            const Icon = modeItem.icon;
            const isSelected = selectedMode === modeItem.id;
            const isUnlocked = modeItem.unlocked;

            return (
              <button
                key={modeItem.id}
                type="button"
                disabled={!isUnlocked}
                onClick={() => isUnlocked && setSelectedMode(modeItem.id as any)}
                className={`text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isUnlocked ? "cursor-pointer" : "cursor-not-allowed opacity-60"
                }`}
              >
                <Card
                  className={`p-5 flex items-start gap-4 border transition-colors h-full ${
                    isSelected
                      ? "border-indigo-600 dark:border-indigo-400 bg-indigo-500/5"
                      : "border-border bg-card hover:border-neutral-400 dark:hover:border-neutral-700"
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? "border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                        : "border-border bg-muted text-muted-foreground"
                    }`}
                  >
                    <Icon className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                  </div>
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-medium text-foreground">{modeItem.name}</h3>
                      {!isUnlocked && (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground shrink-0">
                          <Lock className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                          Requires gaps
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {modeItem.description}
                    </p>
                  </div>
                </Card>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-topic Input for Deep Dive */}
      {selectedMode === "DEEP_DIVE" && (
        <div className="space-y-2">
          <label
            htmlFor="deep-dive-subtopic"
            className="text-xs font-medium text-muted-foreground block"
          >
            Sub-topic focus (for example, Database Indexing or OAuth 2.0)
          </label>
          <input
            id="deep-dive-subtopic"
            type="text"
            value={subTopic}
            onChange={(e) => setSubTopic(e.target.value)}
            disabled={loading}
            placeholder="Enter a specific technical sub-topic"
            className="w-full h-10 rounded-lg border border-input bg-card px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
      )}

      {/* Start CTA */}
      <div className="pt-2 flex justify-end">
        <button
          type="button"
          onClick={handleStart}
          disabled={loading || !selectedTopic || (selectedMode === "DEEP_DIVE" && !subTopic.trim())}
          className={`w-full md:w-auto h-11 px-6 rounded-lg text-sm font-medium transition-colors inline-flex items-center justify-center gap-2 ${
            selectedTopic && (selectedMode !== "DEEP_DIVE" || subTopic.trim())
              ? "bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-white text-white dark:text-neutral-950 cursor-pointer active:scale-[0.98]"
              : "bg-muted text-muted-foreground cursor-not-allowed"
          }`}
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
              Starting session
            </>
          ) : (
            "Start interview"
          )}
        </button>
      </div>
    </div>
  );
}
