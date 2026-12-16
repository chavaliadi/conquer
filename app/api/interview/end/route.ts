import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { sessions, messages, progress } from "@/lib/db/schema";
import { eq, and, asc } from "drizzle-orm";
import { EVALUATION_PROMPT } from "@/lib/prompts/interviewer";
import { getChatCompletion } from "@/lib/ai/provider";
import {
  clearResolvedWeakAreas,
  mergeRecentItems,
  parseFinalEvaluation,
} from "@/lib/ai/scoring";
import { apiError, handleRouteError, parseJsonBody, validationError } from "@/lib/api/errors";
import { endPostSchema } from "@/lib/validation/schemas";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return apiError(401, "unauthorized", "Unauthorized");
    }

    const bodyResult = await parseJsonBody(req);
    if (!bodyResult.ok) {
      return bodyResult.response;
    }

    const parsed = endPostSchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const { sessionId, durationSeconds } = parsed.data;

    // Verify session
    const [session] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.id, sessionId));

    if (!session || session.userId !== userId) {
      return apiError(404, "not_found", "Session not found or access denied");
    }

    const previousReport = session.report as { evaluationFailed?: boolean } | null;
    if (session.status !== "ACTIVE" && session.overallScore !== null && !previousReport?.evaluationFailed) {
      return NextResponse.json(session); // Already evaluated cleanly
    }

    // Load full transcript
    const history = await db
      .select()
      .from(messages)
      .where(eq(messages.sessionId, sessionId))
      .orderBy(asc(messages.createdAt));

    if (history.length === 0) {
      const [updatedSession] = await db
        .update(sessions)
        .set({
          status: "COMPLETED",
          overallScore: 0,
          durationSeconds: durationSeconds || 0,
          updatedAt: new Date(),
        })
        .where(eq(sessions.id, sessionId))
        .returning();
      return NextResponse.json(updatedSession);
    }

    const transcriptText = history
      .map((m) => `${m.role === "user" ? "Candidate" : "Interviewer"}: ${m.content}`)
      .join("\n\n");

    const userPrompt = `Here is the interview transcript for a ${session.difficulty} difficulty session on "${session.topic}":\n\n${transcriptText}`;

    const evaluationResponse = await getChatCompletion({
      modelType: "PRIMARY",
      messages: [
        { role: "system", content: EVALUATION_PROMPT },
        { role: "user", content: userPrompt },
      ],
      responseFormat: "json_object",
    });

    let parsedReport = parseFinalEvaluation(evaluationResponse.content || "");
    if (!parsedReport) {
      console.warn("[EVALUATION_PARSE_RETRY] Retrying malformed evaluation output with stricter prompt");
      const retryResponse = await getChatCompletion({
        modelType: "PRIMARY",
        messages: [
          {
            role: "system",
            content: `${EVALUATION_PROMPT}\n\nSTRICT OUTPUT REQUIREMENT: Your previous response could not be parsed as valid JSON matching the required schema. Return ONLY one raw JSON object with numeric overallScore (0.0-10.0), dimensionScores, strengths, gaps, suggestions, and topicsNotCovered. No markdown fences or prose outside JSON.`,
          },
          { role: "user", content: userPrompt },
        ],
        responseFormat: "json_object",
      });
      parsedReport = parseFinalEvaluation(retryResponse.content || "");
    }

    if (!parsedReport) {
      console.error("[JSON_PARSE_ERROR] Evaluation failed after retry; storing nullable score.");
      const [failedSession] = await db
        .update(sessions)
        .set({
          status: "COMPLETED",
          overallScore: null,
          durationSeconds: durationSeconds || session.durationSeconds || 0,
          report: {
            evaluationFailed: true,
            error: "Structured evaluation failed to parse. Retry evaluation to generate your scorecard.",
          },
          updatedAt: new Date(),
        })
        .where(eq(sessions.id, sessionId))
        .returning();

      return NextResponse.json(failedSession);
    }

    const score = parsedReport.overallScore;

    // Update Session
    const [updatedSession] = await db
      .update(sessions)
      .set({
        status: "COMPLETED",
        overallScore: score,
        durationSeconds: durationSeconds || session.durationSeconds || 0,
        report: parsedReport,
        updatedAt: new Date(),
      })
      .where(eq(sessions.id, sessionId))
      .returning();

    // Update Aggregated Progress
    const [existingProgress] = await db
      .select()
      .from(progress)
      .where(and(eq(progress.userId, userId), eq(progress.topic, session.topic)));

    const profileObj =
      typeof session.profileState === "object" && session.profileState !== null
        ? (session.profileState as Record<string, { status?: string }>)
        : {};
    const strongProfileSkills = Object.entries(profileObj)
      .filter(([, entry]) => entry?.status === "Strong")
      .map(([skill]) => skill);
    const completedConcepts = Array.isArray(session.completedConcepts)
      ? (session.completedConcepts as string[])
      : [];
    const resolvedConcepts = Array.from(new Set([...completedConcepts, ...strongProfileSkills]));

    if (existingProgress) {
      const newCount = existingProgress.sessionsCount + 1;
      const newAvg = (existingProgress.avgScore * existingProgress.sessionsCount + score) / newCount;

      const mergedStrengths = mergeRecentItems(
        Array.isArray(existingProgress.strengths) ? (existingProgress.strengths as string[]) : [],
        parsedReport.strengths,
        10
      );
      const remainingWeak = clearResolvedWeakAreas(
        Array.isArray(existingProgress.weakAreas) ? (existingProgress.weakAreas as string[]) : [],
        resolvedConcepts,
        parsedReport.strengths
      );
      const mergedWeakAreas = mergeRecentItems(remainingWeak, parsedReport.gaps, 10);

      await db
        .update(progress)
        .set({
          avgScore: parseFloat(newAvg.toFixed(2)),
          sessionsCount: newCount,
          strengths: mergedStrengths,
          weakAreas: mergedWeakAreas,
          lastPracticed: new Date(),
        })
        .where(eq(progress.id, existingProgress.id));
    } else {
      await db.insert(progress).values({
        userId,
        topic: session.topic,
        avgScore: score,
        sessionsCount: 1,
        strengths: mergeRecentItems([], parsedReport.strengths, 10),
        weakAreas: mergeRecentItems([], parsedReport.gaps, 10),
      });
    }

    return NextResponse.json(updatedSession);
  } catch (error) {
    return handleRouteError("[INTERVIEW_END_ERROR]", error);
  }
}
