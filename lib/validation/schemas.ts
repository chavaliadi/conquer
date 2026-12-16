import { z } from "zod";
import { TRACK_GRAPHS } from "@/lib/ai/graphs";

const TRACK_KEYS = Object.keys(TRACK_GRAPHS) as [string, ...string[]];
const trackKeyEnum = z.enum(TRACK_KEYS);

const CANONICAL_TOPIC_LABELS: Record<string, string> = {
  "data structures & algorithms": "Data Structures & Algorithms",
  "system design": "System Design",
  "behavioral": "Behavioral",
  "frontend/backend": "Frontend/Backend",
};

export const topicSchema = z
  .string()
  .transform((val) => val.trim().toLowerCase())
  .pipe(trackKeyEnum)
  .transform((key) => CANONICAL_TOPIC_LABELS[key] ?? key);

export const difficultySchema = z.enum(["Easy", "Medium", "Hard"]);

export const modeSchema = z.enum(["STANDARD", "QUICK_FIRE", "DEEP_DIVE", "WEAKNESS_TRAINER"]);

export const uuidSchema = z.string().uuid();

// Keeps undefined distinct from false / "false" so sessions route can resolve
// resume-awareness server-side only when not explicitly opted out.
export const isResumeAwareSchema = z
  .union([z.boolean(), z.literal("true"), z.literal("false")])
  .optional();

export const createSessionSchema = z.object({
  topic: topicSchema,
  difficulty: difficultySchema,
  mode: modeSchema.optional().default("STANDARD"),
  subTopic: z.string().max(200).nullable().optional().default(null),
  isResumeAware: isResumeAwareSchema,
});

export const publicVisibilitySchema = z.object({
  isPublic: z.boolean(),
});

const chatMessageSchema = z
  .object({
    role: z.enum(["user", "assistant", "system"]).optional(),
    content: z.string().optional(),
    parts: z
      .array(
        z
          .object({
            type: z.string(),
            text: z.string().optional(),
          })
          .passthrough()
      )
      .optional(),
  })
  .passthrough();

export const interviewPostSchema = z.object({
  sessionId: uuidSchema,
  messages: z.array(chatMessageSchema).min(1),
  customPersona: z.string().max(500).optional(),
});

export const scorePostSchema = z.object({
  sessionId: uuidSchema,
  turnNumber: z.number().int().nonnegative(),
});

export const endPostSchema = z.object({
  sessionId: uuidSchema,
  durationSeconds: z.number().int().nonnegative().optional().default(0),
});
