// Pure deterministic scoring and fast-path helpers extracted from app/api/interview/score/route.ts.

export const GREETINGS = new Set([
  "hello",
  "hi",
  "hey",
  "yo",
  "sup",
  "greetings",
  "good morning",
  "good afternoon",
  "good evening",
  "test",
]);

export const REFUSALS = new Set([
  "idk",
  "no idea",
  "i dont know",
  "i don't know",
  "not sure",
  "dont know",
  "don't know",
  "skip",
  "next",
  "i can't answer",
  "i cant answer",
]);

// Words that carry no technical content on their own. Checked as whole words,
// and only when the entire answer is made of them.
export const FILLER = new Set([
  "ok",
  "okay",
  "k",
  "yes",
  "yeah",
  "yep",
  "ya",
  "no",
  "nope",
  "nah",
  "sure",
  "fine",
  "right",
  "correct",
  "maybe",
  "hmm",
  "um",
  "umm",
  "idk",
]);

export function cleanJsonString(str: string): string {
  const match = str.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  return match ? match[1].trim() : str.trim();
}

export interface FastPathResult {
  isFastPath: boolean;
  isGreeting: boolean;
  score: number;
  feedback: string;
}

export function evaluateFastPath(rawInput: string): FastPathResult {
  const rawResponse = rawInput.trim();
  const cleanResponse = rawResponse.toLowerCase();

  // Match whole words only. A substring test fires on real answers:
  // "NoSQL" and "Monolith" contain "no", "Hashing" contains "hi".
  const words = cleanResponse
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  const normalized = words.join(" ");
  const isFillerOnly =
    words.length > 0 && words.length <= 3 && words.every((w) => FILLER.has(w));

  const isFastPath =
    !rawResponse ||
    rawResponse.length < 3 ||
    GREETINGS.has(normalized) ||
    REFUSALS.has(normalized) ||
    isFillerOnly;

  if (!isFastPath) {
    return {
      isFastPath: false,
      isGreeting: false,
      score: 0,
      feedback: "",
    };
  }

  const isGreeting = GREETINGS.has(normalized) || words.some((w) => GREETINGS.has(w));
  return {
    isFastPath: true,
    isGreeting,
    score: 0.0,
    feedback: isGreeting
      ? "Please refrain from using greetings or conversational filler; focus on answering the technical question directly."
      : "Please provide a constructive response to the question rather than deferring or refusing to answer.",
  };
}

export function computeLengthScore(rawResponse: string): number {
  const charCount = rawResponse.trim().length;
  if (charCount < 20) return 1.0;
  if (charCount < 60) return 4.0;
  if (charCount < 180) return 7.0;
  if (charCount < 350) return 9.0;
  return 10.0;
}

export function computeStarScore(rawResponse: string): number {
  let starHits = 0;

  // S/T: Situation/Task keywords
  const hasST =
    /\b(project|client|problem|task|situation|team|company|role|required|needed)\b/i.test(
      rawResponse
    );
  if (hasST) starHits += 1;

  // A: Action keywords
  const hasA =
    /\b(i built|i created|i implemented|i analyzed|i optimized|i refactored|i designed|i led|i took action|i set up)\b/i.test(
      rawResponse
    );
  if (hasA) starHits += 1;

  // R: Result keywords
  const hasR =
    /\b(resulted in|outcome|impact|saved|increased|decreased|improved|reduced|delivered|succeeded)\b/i.test(
      rawResponse
    );
  if (hasR) starHits += 1;

  // Metrics / Specificity (numbers, metrics)
  const hasMetrics =
    /\b\d+(?:%|\s*percent|\s*seconds|\s*ms|\s*users|\s*engineers|\s*x|\s*kb|\s*mb|\s*gb|\s*days|\s*weeks|\s*months|\s*hours)\b/i.test(
      rawResponse
    );
  if (hasMetrics) starHits += 1;

  return starHits * 2.5;
}

const TECHNICAL_TOPICS = new Set([
  "data structures & algorithms",
  "frontend/backend",
  "system design",
]);

export function detectQuestionMode(topic: string, questionContent: string): {
  isBehavioral: boolean;
  isTechnical: boolean;
  asksForCode: boolean;
} {
  const normTopic = topic.toLowerCase();
  const isBehavioral = normTopic === "behavioral";
  const isTechnical = TECHNICAL_TOPICS.has(normTopic);
  const asksForCode = /\b(code|implement|function|write|syntax|snippet|develop|program|method|class)\b/i.test(
    questionContent
  );
  return { isBehavioral, isTechnical, asksForCode };
}

export function computeCodeScore(rawResponse: string, isTechnical: boolean, asksForCode: boolean): number {
  if (isTechnical && asksForCode) {
    return rawResponse.includes("```") ? 10.0 : 0.0;
  }
  return 0.0;
}

export function blendAnswerScore(params: {
  llmScore: number;
  lengthScore: number;
  starScore: number;
  codeScore: number;
  isBehavioral: boolean;
  isTechnical: boolean;
  asksForCode: boolean;
}): number {
  const { llmScore, lengthScore, starScore, codeScore, isBehavioral, isTechnical, asksForCode } =
    params;

  let finalScore = llmScore;
  if (isBehavioral) {
    // 70% LLM, 15% STAR compliance, 15% length
    finalScore = llmScore * 0.7 + starScore * 0.15 + lengthScore * 0.15;
  } else if (isTechnical && asksForCode) {
    // 70% LLM, 15% Code Presence, 15% length
    finalScore = llmScore * 0.7 + codeScore * 0.15 + lengthScore * 0.15;
  } else {
    // 80% LLM, 20% length
    finalScore = llmScore * 0.8 + lengthScore * 0.2;
  }

  return Math.max(0.0, Math.min(10.0, parseFloat(finalScore.toFixed(1))));
}

export type DifficultyLevel = "Easy" | "Medium" | "Hard";

export function computeAdaptiveDifficulty(
  scores: number[],
  currentDifficulty: string | null | undefined
): DifficultyLevel {
  const current: DifficultyLevel =
    currentDifficulty === "Easy" || currentDifficulty === "Medium" || currentDifficulty === "Hard"
      ? currentDifficulty
      : "Medium";

  const lastTwoScores = scores.slice(-2);
  if (lastTwoScores.length < 2) {
    return current;
  }

  const runningAverage =
    lastTwoScores.reduce((sum, val) => sum + val, 0) / lastTwoScores.length;

  if (runningAverage >= 8.0 && current !== "Hard") {
    return current === "Easy" ? "Medium" : "Hard";
  }
  if (runningAverage < 5.0 && current !== "Easy") {
    return current === "Hard" ? "Medium" : "Easy";
  }

  return current;
}

export interface ParsedAnswerEvaluation {
  score: number;
  feedback: string;
  profileDelta?: {
    skill?: string;
    status?: string;
    reason?: string;
  };
}

export function parseAnswerEvaluation(rawOutput: string): ParsedAnswerEvaluation | null {
  try {
    const parsed = JSON.parse(cleanJsonString(rawOutput));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    const rawScore = Number(parsed.score);
    if (!Number.isFinite(rawScore) || rawScore < 0 || rawScore > 10) {
      return null;
    }
    const feedback = typeof parsed.feedback === "string" ? parsed.feedback : "";
    const profileDelta =
      typeof parsed.profileDelta === "object" &&
      parsed.profileDelta !== null &&
      !Array.isArray(parsed.profileDelta)
        ? parsed.profileDelta
        : undefined;

    return {
      score: rawScore,
      feedback,
      profileDelta,
    };
  } catch {
    return null;
  }
}

export interface ParsedFinalEvaluation {
  overallScore: number;
  dimensionScores: Record<string, number>;
  strengths: string[];
  gaps: string[];
  suggestions: string[];
  topicsNotCovered: string[];
}

export function parseFinalEvaluation(rawOutput: string): ParsedFinalEvaluation | null {
  try {
    const parsed = JSON.parse(cleanJsonString(rawOutput));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    const overallScore = Number(parsed.overallScore);
    if (!Number.isFinite(overallScore) || overallScore < 0 || overallScore > 10) {
      return null;
    }
    if (
      typeof parsed.dimensionScores !== "object" ||
      parsed.dimensionScores === null ||
      Array.isArray(parsed.dimensionScores)
    ) {
      return null;
    }
    if (!Array.isArray(parsed.strengths) || !Array.isArray(parsed.gaps) || !Array.isArray(parsed.suggestions)) {
      return null;
    }

    return {
      overallScore: parseFloat(overallScore.toFixed(2)),
      dimensionScores: parsed.dimensionScores,
      strengths: parsed.strengths.filter((s: unknown): s is string => typeof s === "string"),
      gaps: parsed.gaps.filter((s: unknown): s is string => typeof s === "string"),
      suggestions: parsed.suggestions.filter((s: unknown): s is string => typeof s === "string"),
      topicsNotCovered: Array.isArray(parsed.topicsNotCovered)
        ? parsed.topicsNotCovered.filter((s: unknown): s is string => typeof s === "string")
        : [],
    };
  } catch {
    return null;
  }
}

function tokenizeConceptTerms(value: string): string[] {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function clearResolvedWeakAreas(
  weakAreas: string[],
  resolvedConcepts: string[],
  newStrengths: string[] = []
): string[] {
  if (weakAreas.length === 0 || (resolvedConcepts.length === 0 && newStrengths.length === 0)) {
    return weakAreas;
  }

  const resolvedTokenSets = resolvedConcepts
    .map(tokenizeConceptTerms)
    .filter((tokens) => tokens.length > 0);
  const strengthLowerSet = new Set(newStrengths.map((s) => s.trim().toLowerCase()).filter(Boolean));
  const resolvedExactSet = new Set(
    resolvedConcepts.map((c) => c.trim().toLowerCase()).filter(Boolean)
  );

  return weakAreas.filter((weak) => {
    const trimmedLower = weak.trim().toLowerCase();
    if (!trimmedLower) return false;
    if (strengthLowerSet.has(trimmedLower) || resolvedExactSet.has(trimmedLower)) {
      return false;
    }

    const weakTokens = new Set(tokenizeConceptTerms(weak));
    const matchesResolvedConcept = resolvedTokenSets.some((tokens) =>
      tokens.every((t) => weakTokens.has(t))
    );
    return !matchesResolvedConcept;
  });
}

export function mergeRecentItems(
  existing: string[],
  incoming: string[],
  maxItems = 10
): string[] {
  const incomingLower = new Set(incoming.map((s) => s.trim().toLowerCase()).filter(Boolean));
  const keptExisting = existing.filter((item) => {
    const norm = item.trim().toLowerCase();
    return Boolean(norm) && !incomingLower.has(norm);
  });

  const dedupedIncoming: string[] = [];
  const seenIncoming = new Set<string>();
  for (const item of incoming) {
    const trimmed = item.trim();
    const norm = trimmed.toLowerCase();
    if (trimmed && !seenIncoming.has(norm)) {
      seenIncoming.add(norm);
      dedupedIncoming.push(trimmed);
    }
  }

  return [...keptExisting, ...dedupedIncoming].slice(-maxItems);
}
