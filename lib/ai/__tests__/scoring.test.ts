import { describe, it, expect } from "vitest";
import {
  blendAnswerScore,
  cleanJsonString,
  computeCodeScore,
  computeLengthScore,
  computeStarScore,
  detectQuestionMode,
  evaluateFastPath,
} from "@/lib/ai/scoring";

describe("Fast-path filter", () => {
  // 18-input table from PR #1 locking in whole-word filler vs technical answers.
  const nonFastPathInputs = [
    "NoSQL",
    "Node.js",
    "Monolith",
    "Normalization",
    "O(n)",
    "No, a B-tree",
    "Two pointers",
    "Yes, because the index is sorted",
  ];

  const fastPathInputs = [
    "hi",
    "Hello!",
    "idk",
    "ok",
    "no",
    "sure",
    "skip",
    "yeah ok",
    "I don't know.",
    "I can't answer",
  ];

  it.each(nonFastPathInputs)("does NOT trigger fast path for technical answer: %s", (input) => {
    expect(evaluateFastPath(input).isFastPath).toBe(false);
  });

  it.each(fastPathInputs)("triggers fast path for filler/greeting/refusal: %s", (input) => {
    const res = evaluateFastPath(input);
    expect(res.isFastPath).toBe(true);
    expect(res.score).toBe(0.0);
  });

  it("distinguishes greetings from refusals and rejects blank input", () => {
    expect(evaluateFastPath("").isFastPath).toBe(true);
    expect(evaluateFastPath("ab").isFastPath).toBe(true);
    expect(evaluateFastPath("Hello!").isGreeting).toBe(true);
    expect(evaluateFastPath("skip").isGreeting).toBe(false);
  });
});

describe("Length score curve", () => {
  it("scores length buckets strictly according to character thresholds", () => {
    expect(computeLengthScore("12345")).toBe(1.0); // < 20
    expect(computeLengthScore("a".repeat(19))).toBe(1.0);
    expect(computeLengthScore("a".repeat(20))).toBe(4.0); // 20..59
    expect(computeLengthScore("a".repeat(60))).toBe(7.0); // 60..179
    expect(computeLengthScore("a".repeat(180))).toBe(9.0); // 180..349
    expect(computeLengthScore("a".repeat(350))).toBe(10.0); // >= 350
  });
});

describe("STAR format regex scoring", () => {
  it("awards 2.5 per matched S/T, Action, Result, and Metric bucket", () => {
    expect(computeStarScore("Generic narrative without expected keywords.")).toBe(0.0);
    expect(computeStarScore("On this project my team needed better latency.")).toBe(2.5);
    expect(
      computeStarScore("On this project, I implemented a cache layer for our client.")
    ).toBe(5.0);
    expect(
      computeStarScore(
        "On this project, I implemented a cache layer which improved latency."
      )
    ).toBe(7.5);
    expect(
      computeStarScore(
        "On this project, I implemented a cache layer which reduced p99 latency by 45% across 100000 users."
      )
    ).toBe(10.0);
  });
});

describe("Score blending branches and helpers", () => {
  it("uses 70/15/15 blend for behavioral answers", () => {
    const mode = detectQuestionMode("Behavioral", "Tell me about a time you led a project.");
    expect(mode).toEqual({ isBehavioral: true, isTechnical: false, asksForCode: false });

    const score = blendAnswerScore({
      llmScore: 8.0,
      starScore: 10.0,
      lengthScore: 4.0,
      codeScore: 0,
      ...mode,
    });
    // 8*0.7 + 10*0.15 + 4*0.15 = 5.6 + 1.5 + 0.6 = 7.7
    expect(score).toBe(7.7);
  });

  it("uses 70/15/15 blend when technical question asks for code", () => {
    const mode = detectQuestionMode(
      "Data Structures & Algorithms",
      "Implement a binary search function in JavaScript."
    );
    expect(mode).toEqual({ isBehavioral: false, isTechnical: true, asksForCode: true });

    const withCode = computeCodeScore("```ts\nfunction bs() {}\n```", mode.isTechnical, mode.asksForCode);
    const withoutCode = computeCodeScore("binary search splits the array", mode.isTechnical, mode.asksForCode);
    expect(withCode).toBe(10.0);
    expect(withoutCode).toBe(0.0);

    expect(
      blendAnswerScore({
        llmScore: 8.0,
        starScore: 0,
        lengthScore: 7.0,
        codeScore: withCode,
        ...mode,
      })
    ).toBe(8.2); // 5.6 + 1.5 + 1.05 = 8.15 -> 8.2

    expect(
      blendAnswerScore({
        llmScore: 8.0,
        starScore: 0,
        lengthScore: 7.0,
        codeScore: withoutCode,
        ...mode,
      })
    ).toBe(6.6); // IEEE 754: 5.6 + 1.05 === 6.6499999999999995 -> 6.6
  });

  it("uses 80/20 blend for conceptual technical questions not asking for code", () => {
    const mode = detectQuestionMode(
      "System Design",
      "Explain how consistent hashing distributes load across cache nodes."
    );
    expect(mode).toEqual({ isBehavioral: false, isTechnical: true, asksForCode: false });

    const score = blendAnswerScore({
      llmScore: 9.0,
      starScore: 0,
      lengthScore: 4.0,
      codeScore: 0,
      ...mode,
    });
    // 9*0.8 + 4*0.2 = 7.2 + 0.8 = 8.0
    expect(score).toBe(8.0);
  });

  it("clamps scores cleanly between 0.0 and 10.0 and strips markdown JSON fences", () => {
    expect(
      blendAnswerScore({
        llmScore: 15.0,
        starScore: 10.0,
        lengthScore: 10.0,
        codeScore: 0,
        isBehavioral: false,
        isTechnical: false,
        asksForCode: false,
      })
    ).toBe(10.0);

    expect(cleanJsonString("```json\n{\"score\": 8}\n```")).toBe('{"score": 8}');
    expect(cleanJsonString('  {"score": 7}  ')).toBe('{"score": 7}');
  });
});
