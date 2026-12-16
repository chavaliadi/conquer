"use client";

import React, { useState, useEffect } from "react";
import { User, Sliders, MessageSquare, CheckCircle2, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";

export default function SettingsPage() {
  const [role, setRole] = useState("Fullstack Engineer");
  const [experience, setExperience] = useState("Mid-level (2-5 years)");
  const [difficulty, setDifficulty] = useState("Medium");
  const [weeklyGoal, setWeeklyGoal] = useState(3);
  const [customPersona, setCustomPersona] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    const savedRole = localStorage.getItem("conquer_pref_role");
    const savedExp = localStorage.getItem("conquer_pref_exp");
    const savedDiff = localStorage.getItem("conquer_pref_diff");
    const savedGoal = localStorage.getItem("conquer_weekly_goal");
    const savedPersona = localStorage.getItem("conquer_pref_persona");

    if (savedRole) setRole(savedRole);
    if (savedExp) setExperience(savedExp);
    if (savedDiff) setDifficulty(savedDiff);
    if (savedGoal) setWeeklyGoal(parseInt(savedGoal, 10) || 3);
    if (savedPersona) setCustomPersona(savedPersona);
  }, []);

  const handleSave = () => {
    setIsSaving(true);
    setSaveSuccess(false);

    localStorage.setItem("conquer_pref_role", role);
    localStorage.setItem("conquer_pref_exp", experience);
    localStorage.setItem("conquer_pref_diff", difficulty);
    localStorage.setItem("conquer_weekly_goal", String(weeklyGoal));
    localStorage.setItem("conquer_pref_persona", customPersona);

    setTimeout(() => {
      setIsSaving(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    }, 300);
  };

  return (
    <div className="max-w-3xl mx-auto px-6 py-8 space-y-8 pb-24 text-foreground">
      {/* Header */}
      <div className="border-b border-border pb-6 space-y-1">
        <h1 className="text-2xl md:text-3xl font-medium tracking-[-0.02em] text-foreground">
          Settings
        </h1>
        <p className="text-muted-foreground text-sm">
          Configure weekly targets, local preferences, and custom interviewer instructions
        </p>
      </div>

      <div className="space-y-8">
        {/* Interview Profile Card */}
        <div className="space-y-3">
          <div className="flex items-center gap-2.5">
            <User className="w-4 h-4 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
            <div>
              <h2 className="text-sm font-medium text-foreground">Interview profile</h2>
              <p className="text-xs text-muted-foreground">
                Saved locally in this browser
              </p>
            </div>
          </div>

          <Card className="p-5 border-border bg-card space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-2">
                <label htmlFor="pref-role" className="text-xs font-medium text-muted-foreground block">
                  Target engineering role
                </label>
                <select
                  id="pref-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-input bg-background text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="Frontend Engineer">Frontend Engineer</option>
                  <option value="Backend Engineer">Backend Engineer</option>
                  <option value="Fullstack Engineer">Fullstack Engineer</option>
                  <option value="Mobile Engineer (iOS/Android)">Mobile Engineer (iOS/Android)</option>
                  <option value="DevOps / SRE Engineer">DevOps / SRE Engineer</option>
                  <option value="Machine Learning / AI Engineer">Machine Learning / AI Engineer</option>
                </select>
              </div>

              <div className="space-y-2">
                <label htmlFor="pref-exp" className="text-xs font-medium text-muted-foreground block">
                  Experience level
                </label>
                <select
                  id="pref-exp"
                  value={experience}
                  onChange={(e) => setExperience(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-input bg-background text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="Junior (0-2 years)">Junior (0-2 years)</option>
                  <option value="Mid-level (2-5 years)">Mid-level (2-5 years)</option>
                  <option value="Senior (5+ years)">Senior (5+ years)</option>
                  <option value="Staff / Principal Developer">Staff / Principal Developer</option>
                </select>
              </div>
            </div>
          </Card>
        </div>

        {/* Calibration Preferences Card */}
        <div className="space-y-3">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-4 h-4 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
            <div>
              <h2 className="text-sm font-medium text-foreground">Practice calibration</h2>
              <p className="text-xs text-muted-foreground">
                Default difficulty preference and weekly session target
              </p>
            </div>
          </div>

          <Card className="p-5 border-border bg-card space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-2">
                <span className="text-xs font-medium text-muted-foreground block">
                  Preferred difficulty
                </span>
                <div className="flex gap-2">
                  {["Easy", "Medium", "Hard"].map((diff) => {
                    const isSelected = difficulty === diff;
                    return (
                      <button
                        key={diff}
                        type="button"
                        onClick={() => setDifficulty(diff)}
                        className={`flex-1 h-9 rounded-lg text-xs font-medium border transition-colors cursor-pointer select-none ${
                          isSelected
                            ? "bg-indigo-600 dark:bg-indigo-500 border-indigo-600 dark:border-indigo-500 text-white"
                            : "bg-background border-input text-muted-foreground hover:text-foreground hover:border-neutral-400 dark:hover:border-neutral-700"
                        }`}
                      >
                        {diff}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="weekly-goal-range" className="text-xs font-medium text-muted-foreground block">
                  Weekly mock interview goal
                </label>
                <div className="flex items-center gap-3 h-9">
                  <input
                    id="weekly-goal-range"
                    type="range"
                    min="1"
                    max="10"
                    value={weeklyGoal}
                    onChange={(e) => setWeeklyGoal(parseInt(e.target.value, 10))}
                    className="flex-1 h-1.5 bg-muted rounded-lg appearance-none cursor-pointer accent-indigo-600 dark:accent-indigo-400"
                  />
                  <span className="text-sm font-medium tabular-nums w-6 text-right">
                    {weeklyGoal}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Tracked on your workspace goal ring.
                </p>
              </div>
            </div>
          </Card>
        </div>

        {/* Custom Persona Card */}
        <div className="space-y-3">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="w-4 h-4 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
            <div>
              <h2 className="text-sm font-medium text-foreground">Interviewer persona</h2>
              <p className="text-xs text-muted-foreground">
                Instructions appended to the interviewer system prompt during live turns (up to 500 characters)
              </p>
            </div>
          </div>

          <Card className="p-5 border-border bg-card space-y-3">
            <label htmlFor="custom-persona" className="text-xs font-medium text-muted-foreground block">
              Persona override instructions
            </label>
            <textarea
              id="custom-persona"
              maxLength={500}
              value={customPersona}
              onChange={(e) => setCustomPersona(e.target.value)}
              placeholder="Example: Focus on low-level latency budgets, memory overhead, and failure modes."
              className="w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring min-h-[96px] resize-y"
            />
          </Card>
        </div>

        {/* Save Button */}
        <div className="flex items-center gap-4 pt-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="h-10 px-5 rounded-lg bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-white text-white dark:text-neutral-950 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
                Saving
              </>
            ) : (
              "Save settings"
            )}
          </button>

          {saveSuccess && (
            <div className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
              <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              Settings saved
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
