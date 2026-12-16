"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Upload,
  FileText,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ShieldCheck,
  X,
  Play,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { useInterviewStore } from "@/lib/store/interview-store";

type UploadState = "idle" | "dragging" | "uploading" | "success" | "error";

const tracks = [
  "Data Structures & Algorithms",
  "System Design",
  "Behavioral",
  "Frontend/Backend",
];

const difficulties = ["Easy", "Medium", "Hard"];

export default function ResumePage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const startSessionStore = useInterviewStore((state) => state.startSession);

  const [uploadState, setUploadState] = useState<UploadState>("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [resume, setResume] = useState<{
    hasResume: boolean;
    fileName: string | null;
    uploadedAt: string | null;
  } | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [deleting, setDeleting] = useState(false);

  const [selectedTopic, setSelectedTopic] = useState("System Design");
  const [selectedDifficulty, setSelectedDifficulty] = useState("Medium");
  const [loadingSession, setLoadingSession] = useState(false);

  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const res = await fetch("/api/resume/upload");
        if (res.ok) {
          const data = await res.json();
          setResume(data);
        }
      } catch (e) {
        console.error("Failed to load resume status:", e);
      } finally {
        setLoadingStatus(false);
      }
    };
    fetchStatus();
  }, []);

  const handleUpload = async (file: File) => {
    if (file.type !== "application/pdf") {
      setErrorMessage("Only PDF files are accepted.");
      setUploadState("error");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMessage("File too large — maximum 5MB.");
      setUploadState("error");
      return;
    }

    setUploadState("uploading");
    setErrorMessage("");

    const formData = new FormData();
    formData.append("resume", file);

    try {
      const res = await fetch("/api/resume/upload", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.error || "Upload failed");
      }

      const data = await res.json();
      setUploadState("success");
      setResume({
        hasResume: true,
        fileName: data.fileName,
        uploadedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      setErrorMessage(err.message || "Upload failed. Please try again.");
      setUploadState("error");
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await fetch("/api/resume/upload", { method: "DELETE" });
      if (res.ok) {
        setResume({ hasResume: false, fileName: null, uploadedAt: null });
        setUploadState("idle");
      }
    } catch (e) {
      console.error("Failed to delete resume:", e);
    } finally {
      setDeleting(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setUploadState("idle");
    const file = e.dataTransfer.files[0];
    if (file) handleUpload(file);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setUploadState("dragging");
  };

  const handleDragLeave = () => {
    if (uploadState === "dragging") setUploadState("idle");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleUpload(file);
  };

  const handleStartResumeInterview = async () => {
    if (!resume?.hasResume) return;
    setLoadingSession(true);

    try {
      const response = await fetch("/api/sessions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          topic: selectedTopic,
          difficulty: selectedDifficulty,
          mode: "STANDARD",
          isResumeAware: true,
        }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        throw new Error(errBody?.error || "Failed to create resume-aware session");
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
    } catch (error) {
      console.error("Failed to start resume mock session:", error);
      setLoadingSession(false);
    }
  };

  const formatDate = (dateStr: string) =>
    new Date(dateStr).toLocaleDateString(undefined, {
      month: "long",
      day: "numeric",
      year: "numeric",
    });

  return (
    <div className="max-w-3xl mx-auto px-6 py-8 space-y-8 pb-24">
      {/* Header */}
      <div className="border-b border-border pb-6 space-y-1">
        <h1 className="text-2xl md:text-3xl font-medium tracking-[-0.02em] text-foreground">
          Resume manager
        </h1>
        <p className="text-muted-foreground text-sm">
          Upload a PDF resume so interview prompts reference your projects and architecture
        </p>
      </div>

      {/* Info Banner */}
      <div className="flex items-start gap-3 p-4 rounded-xl bg-card border border-border">
        <FileText className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <p className="text-xs text-muted-foreground leading-relaxed">
          When a resume is stored, the interviewer will tailor questions directly to your{" "}
          <span className="text-foreground font-medium">projects, systems, and technology stack</span>{" "}
          across all practice modes.
        </p>
      </div>

      {loadingStatus ? (
        <div className="flex items-center justify-center h-40 gap-2 text-muted-foreground text-sm">
          <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
          Loading resume status
        </div>
      ) : resume?.hasResume ? (
        <div className="space-y-8">
          {/* Active Resume Card */}
          <Card className="p-6 border-border bg-card space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center shrink-0">
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-700 dark:text-emerald-400"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-foreground truncate max-w-[280px]">
                      {resume.fileName}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-medium border border-emerald-500/25">
                      Active
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Uploaded {resume.uploadedAt ? formatDate(resume.uploadedAt) : "recently"}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-300">
              <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span>Resume-aware prompting is active for your upcoming sessions.</span>
            </div>

            <div className="flex items-center justify-between border-t border-border pt-4">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 dark:hover:text-indigo-300 transition-colors cursor-pointer"
              >
                Replace PDF
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:text-rose-500 transition-colors cursor-pointer disabled:opacity-50"
              >
                {deleting ? (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <Trash2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                )}
                Remove resume
              </button>
            </div>
          </Card>

          {/* Resume-Aware Interview Launcher */}
          <div className="space-y-3">
            <h2 className="text-sm font-medium text-foreground">
              Start resume-aware session
            </h2>

            <Card className="p-6 border-border bg-card space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <label htmlFor="resume-track" className="text-xs font-medium text-muted-foreground block">
                    Interview track
                  </label>
                  <select
                    id="resume-track"
                    value={selectedTopic}
                    onChange={(e) => setSelectedTopic(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-input bg-background text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    {tracks.map((track) => (
                      <option key={track} value={track}>
                        {track}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-medium text-muted-foreground block">
                    Difficulty
                  </span>
                  <div className="flex gap-2">
                    {difficulties.map((diff) => {
                      const isSelected = selectedDifficulty === diff;
                      return (
                        <button
                          key={diff}
                          type="button"
                          onClick={() => setSelectedDifficulty(diff)}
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
              </div>

              <button
                type="button"
                onClick={handleStartResumeInterview}
                disabled={loadingSession}
                className="w-full h-10 rounded-lg bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-white disabled:opacity-50 text-white dark:text-neutral-950 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {loadingSession ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
                    Starting session
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                    Start resume-aware interview
                  </>
                )}
              </button>
            </Card>
          </div>
        </div>
      ) : (
        /* Drop Zone */
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={() =>
            uploadState === "idle" || uploadState === "error"
              ? fileInputRef.current?.click()
              : null
          }
          className={`relative rounded-xl border-2 border-dashed transition-colors min-h-[220px] flex flex-col items-center justify-center gap-4 px-8 cursor-pointer select-none ${
            uploadState === "dragging"
              ? "border-indigo-500 bg-indigo-500/5"
              : uploadState === "uploading"
              ? "border-border bg-card cursor-not-allowed"
              : uploadState === "error"
              ? "border-rose-500/40 bg-rose-500/5"
              : "border-border hover:border-neutral-400 dark:hover:border-neutral-700 bg-card"
          }`}
        >
          {uploadState === "uploading" ? (
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="w-6 h-6 text-indigo-500 animate-spin" strokeWidth={1.5} aria-hidden="true" />
              <p className="text-sm text-muted-foreground">Extracting PDF text</p>
            </div>
          ) : uploadState === "error" ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <AlertTriangle className="w-6 h-6 text-rose-500" strokeWidth={1.5} aria-hidden="true" />
              <div>
                <p className="text-sm font-medium text-rose-600 dark:text-rose-400">Upload failed</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-xs leading-relaxed">
                  {errorMessage}
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setUploadState("idle");
                }}
                className="text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 transition-colors font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                Try again
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 text-center">
              <div className="w-10 h-10 rounded-lg border border-border bg-muted flex items-center justify-center">
                <Upload
                  className={`w-5 h-5 transition-colors ${
                    uploadState === "dragging" ? "text-indigo-500" : "text-muted-foreground"
                  }`}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">
                  {uploadState === "dragging" ? "Drop your PDF here" : "Drag and drop your resume"}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  or <span className="text-indigo-600 dark:text-indigo-400 font-medium">browse files</span> &mdash; PDF up to 5MB
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={handleFileChange}
      />
    </div>
  );
}
