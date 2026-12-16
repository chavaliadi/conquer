import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { sessions, messages, progress } from "@/lib/db/schema";
import { eq, and, asc } from "drizzle-orm";
import { EVALUATION_PROMPT } from "@/lib/prompts/interviewer";
import { getChatCompletion } from "@/lib/ai/provider";
import { apiError, handleRouteError, parseJsonBody, validationError } from "@/lib/api/errors";
import { endPostSchema } from "@/lib/validation/schemas";

export const maxDuration = 60;

function cleanJsonString(str: string): string {
  const match = str.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  return match ? match[1].trim() : str.trim();
}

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

    if (session.status !== "ACTIVE") {
      return NextResponse.json(session); // Already completed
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

    const evaluationResponse = await getChatCompletion({
      modelType: "PRIMARY",
      messages: [
        { role: "system", content: EVALUATION_PROMPT },
        { role: "user", content: `Here is the interview transcript for a ${session.difficulty} difficulty session on "${session.topic}":\n\n${transcriptText}` },
      ],
      responseFormat: "json_object",
    });

    const reportContent = evaluationResponse.content || "";
    let parsedReport;
    try {
      const cleanedJson = cleanJsonString(reportContent);
      parsedReport = JSON.parse(cleanedJson);
    } catch (parseErr) {
      console.error("[JSON_PARSE_ERROR] Raw report content:", reportContent, parseErr);
      parsedReport = {
        overallScore: 5.0,
        dimensionScores: {
          technicalDepth: 5.0,
          specificity: 5.0,
          problemSolving: 5.0,
          communication: 5.0,
          starFormat: 5.0,
          followUpHandling: 5.0,
        },
        strengths: ["Completed the conversation session."],
        gaps: ["Evaluation generation had a parsing issue."],
        suggestions: ["Review the transcript to assess your depth and performance."],
        topicsNotCovered: [],
      };
    }

    const score = parseFloat(parsedReport.overallScore) || 0;

    // Update Session
    const [updatedSession] = await db
      .update(sessions)
      .set({
        status: "COMPLETED",
        overallScore: score,
        durationSeconds: durationSeconds || 0,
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

    if (existingProgress) {
      const newCount = existingProgress.sessionsCount + 1;
      const newAvg = (existingProgress.avgScore * existingProgress.sessionsCount + score) / newCount;

      const mergedStrengths = Array.from(
        new Set([...(existingProgress.strengths as string[]), ...(parsedReport.strengths || [])])
      ).slice(0, 10);
      const mergedWeakAreas = Array.from(
        new Set([...(existingProgress.weakAreas as string[]), ...(parsedReport.gaps || [])])
      ).slice(0, 10);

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
        strengths: parsedReport.strengths || [],
        weakAreas: parsedReport.gaps || [],
      });
    }

    return NextResponse.json(updatedSession);
  } catch (error) {
    return handleRouteError("[INTERVIEW_END_ERROR]", error);
  }
}
