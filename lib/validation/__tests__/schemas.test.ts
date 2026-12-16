import { describe, it, expect } from "vitest";
import { TRACK_GRAPHS } from "@/lib/ai/graphs";
import {
  createSessionSchema,
  endPostSchema,
  interviewPostSchema,
  publicVisibilitySchema,
  scorePostSchema,
  topicSchema,
  uuidSchema,
} from "@/lib/validation/schemas";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

describe("Validation schemas", () => {
  it("validates topics derived from TRACK_GRAPHS keys case-insensitively", () => {
    for (const key of Object.keys(TRACK_GRAPHS)) {
      expect(topicSchema.safeParse(key).success).toBe(true);
      expect(topicSchema.safeParse(key.toUpperCase()).success).toBe(true);
    }

    const canonical = topicSchema.parse("data structures & algorithms");
    expect(canonical).toBe("Data Structures & Algorithms");

    expect(topicSchema.safeParse("Blockchain").success).toBe(false);
  });

  it("validates createSessionSchema and preserves isResumeAware undefined vs false", () => {
    const omitted = createSessionSchema.parse({
      topic: "System Design",
      difficulty: "Medium",
    });
    expect(omitted.mode).toBe("STANDARD");
    expect(omitted.subTopic).toBeNull();
    expect(omitted.isResumeAware).toBeUndefined();

    const falseBool = createSessionSchema.parse({
      topic: "Behavioral",
      difficulty: "Easy",
      isResumeAware: false,
    });
    expect(falseBool.isResumeAware).toBe(false);

    const falseStr = createSessionSchema.parse({
      topic: "Behavioral",
      difficulty: "Hard",
      isResumeAware: "false",
    });
    expect(falseStr.isResumeAware).toBe("false");

    expect(
      createSessionSchema.safeParse({
        topic: "System Design",
        difficulty: "Extreme",
      }).success
    ).toBe(false);

    expect(
      createSessionSchema.safeParse({
        topic: "System Design",
        difficulty: "Medium",
        subTopic: "a".repeat(201),
      }).success
    ).toBe(false);
  });

  it("enforces UUID format, message bounds, and customPersona length on interviewPostSchema", () => {
    expect(
      interviewPostSchema.safeParse({
        sessionId: VALID_UUID,
        messages: [{ role: "user", content: "hello" }],
        customPersona: "Be strict on complexity.",
      }).success
    ).toBe(true);

    expect(
      interviewPostSchema.safeParse({
        sessionId: "not-a-uuid",
        messages: [{ role: "user", content: "hello" }],
      }).success
    ).toBe(false);

    expect(
      interviewPostSchema.safeParse({
        sessionId: VALID_UUID,
        messages: [],
      }).success
    ).toBe(false);

    expect(
      interviewPostSchema.safeParse({
        sessionId: VALID_UUID,
        messages: [{ role: "user", content: "hello" }],
        customPersona: "x".repeat(501),
      }).success
    ).toBe(false);
  });

  it("enforces non-negative integer constraints and booleans on score/end/public schemas", () => {
    expect(scorePostSchema.safeParse({ sessionId: VALID_UUID, turnNumber: 0 }).success).toBe(true);
    expect(scorePostSchema.safeParse({ sessionId: VALID_UUID, turnNumber: -1 }).success).toBe(
      false
    );
    expect(scorePostSchema.safeParse({ sessionId: VALID_UUID, turnNumber: 1.5 }).success).toBe(
      false
    );

    expect(endPostSchema.parse({ sessionId: VALID_UUID }).durationSeconds).toBe(0);
    expect(
      endPostSchema.safeParse({ sessionId: VALID_UUID, durationSeconds: -5 }).success
    ).toBe(false);

    expect(publicVisibilitySchema.safeParse({ isPublic: true }).success).toBe(true);
    expect(publicVisibilitySchema.safeParse({ isPublic: "true" }).success).toBe(false);
    expect(uuidSchema.safeParse("bad").success).toBe(false);
  });
});
