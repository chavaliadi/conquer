import { NextResponse } from "next/server";
import { auth, currentUser } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { users, sessions, messages, progress } from "@/lib/db/schema";
import { eq, desc, and, sql } from "drizzle-orm";

import { getInterviewerPrompt, getRandomSubTopic } from "@/lib/prompts/interviewer";
import { getChatCompletion } from "@/lib/ai/provider";
import { getStartingConcept, TRACK_GRAPHS } from "@/lib/ai/graphs";
import { apiError, handleRouteError, parseJsonBody, validationError } from "@/lib/api/errors";
import { createSessionSchema, uuidSchema } from "@/lib/validation/schemas";
import { z } from "zod";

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

    const parsed = createSessionSchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const { topic, difficulty, mode, subTopic, isResumeAware } = parsed.data;

    // Sync Clerk User with DB
    const clerkUser = await currentUser();
    const email = clerkUser?.emailAddresses[0]?.emailAddress || "";
    const name = `${clerkUser?.firstName || ""} ${clerkUser?.lastName || ""}`.trim();

    await db.insert(users).values({
      id: userId,
      email,
      name,
    }).onConflictDoUpdate({
      target: users.id,
      set: { email, name, updatedAt: new Date() }
    });

    // Fetch user's resume (if any) for resume-aware prompting
    const [userRecord] = await db.select().from(users).where(eq(users.id, userId));
    const fullResumeText = userRecord?.resumeText || undefined;

    // Resolve resume-awareness here rather than trusting every caller to send it.
    // An explicit false opts out; anything else falls back to "do we have a resume".
    const optedOut = isResumeAware === false || isResumeAware === "false";
    const finalResumeAware = !optedOut && !!fullResumeText;

    let finalSubTopic = subTopic;
    if (!finalSubTopic && !finalResumeAware && (mode === "STANDARD" || mode === "QUICK_FIRE")) {
      finalSubTopic = getRandomSubTopic(topic);
    }

    // Fetch weak areas if in WEAKNESS_TRAINER mode
    let weakAreas: string[] = [];
    if (mode === "WEAKNESS_TRAINER") {
      const [existingProgress] = await db
        .select()
        .from(progress)
        .where(and(eq(progress.userId, userId), eq(progress.topic, topic)));
      if (existingProgress && Array.isArray(existingProgress.weakAreas)) {
        weakAreas = existingProgress.weakAreas as string[];
      }
    }

    // Determine starting concept node from concept graph
    const startConcept = getStartingConcept(topic, difficulty as any);
    const graph = TRACK_GRAPHS[topic.toLowerCase().trim()];
    const startingNode = graph && startConcept ? graph[startConcept] : undefined;

    // Create session
    const [newSession] = await db.insert(sessions).values({
      userId,
      topic,
      difficulty,
      activeDifficulty: difficulty, // Initial dynamic difficulty
      mode,
      subTopic: finalSubTopic,
      isResumeAware: finalResumeAware,
      status: "ACTIVE",
      currentConcept: startConcept || null,
      profileState: {},
      completedConcepts: [],
    }).returning();

    // Generate first greeting / question (resume-aware if uploaded and enabled)
    const basePrompt = getInterviewerPrompt({
      topic,
      difficulty,
      resumeText: finalResumeAware ? fullResumeText : undefined,
      mode,
      subTopic: finalSubTopic,
      weakAreas,
    });

    const conceptInstructions = startingNode
      ? `\n\n### Active Concept to Probe: ${startingNode.name}\nGuidelines: ${startingNode.questionPrompt}\nAsk a question matching the active difficulty: ${difficulty}.`
      : "";

    const systemPrompt = `${basePrompt}${conceptInstructions}`;

    const completion = await getChatCompletion({
      modelType: mode === "QUICK_FIRE" ? "FAST" : "PRIMARY",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: "Please introduce yourself, state the topic and difficulty, and ask the first interview question. Keep it concise (2-4 sentences max)." }
      ]
    });
    const firstQuestion = completion.content || "Hello! Let's begin the interview. Could you please introduce yourself and tell me a bit about your experience?";

    // Save as first assistant message
    await db.insert(messages).values({
      sessionId: newSession.id,
      role: "assistant",
      content: firstQuestion,
      turnNumber: 1,
    });

    // Update total turns in session
    await db.update(sessions)
      .set({ totalTurns: 1 })
      .where(eq(sessions.id, newSession.id));

    return NextResponse.json(newSession);
  } catch (error) {
    return handleRouteError("[SESSIONS_POST_ERROR]", error);
  }
}

export async function GET(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return apiError(401, "unauthorized", "Unauthorized");
    }

    const { searchParams } = new URL(req.url);
    const rawSessionId = searchParams.get("sessionId");

    if (rawSessionId !== null) {
      const parsedQuery = z
        .object({ sessionId: uuidSchema })
        .safeParse({ sessionId: rawSessionId });

      if (!parsedQuery.success) {
        return validationError(parsedQuery.error);
      }

      const [session] = await db
        .select()
        .from(sessions)
        .where(and(eq(sessions.id, parsedQuery.data.sessionId), eq(sessions.userId, userId)));

      if (!session) {
        return apiError(404, "not_found", "Session not found");
      }

      return NextResponse.json(session);
    }

    const userSessions = await db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, userId))
      .orderBy(desc(sessions.createdAt));

    return NextResponse.json(userSessions);
  } catch (error) {
    return handleRouteError("[SESSIONS_GET_ERROR]", error);
  }
}

export async function DELETE(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return apiError(401, "unauthorized", "Unauthorized");
    }

    const { searchParams } = new URL(req.url);
    const parsedQuery = z
      .object({ sessionId: uuidSchema })
      .safeParse({ sessionId: searchParams.get("sessionId") });

    if (!parsedQuery.success) {
      return validationError(parsedQuery.error);
    }

    const { sessionId } = parsedQuery.data;

    const [targetSession] = await db
      .select()
      .from(sessions)
      .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)));

    if (!targetSession) {
      return apiError(404, "not_found", "Session not found or access denied");
    }

    const remainingCondition = sql`${sessions.userId} = ${userId} AND ${sessions.topic} = ${targetSession.topic} AND ${sessions.status} = 'COMPLETED' AND ${sessions.overallScore} IS NOT NULL`;

    // Delete session (cascades messages) and recompute/clean topic progress atomically via Neon batch transaction.
    await db.batch([
      db
        .delete(sessions)
        .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId))),
      db
        .update(progress)
        .set({
          sessionsCount: sql`(SELECT COUNT(*)::int FROM ${sessions} WHERE ${remainingCondition})`,
          avgScore: sql`COALESCE((SELECT ROUND(AVG(${sessions.overallScore})::numeric, 2)::double precision FROM ${sessions} WHERE ${remainingCondition}), 0)`,
          lastPracticed: sql`COALESCE((SELECT MAX(${sessions.createdAt}) FROM ${sessions} WHERE ${remainingCondition}), ${progress.lastPracticed})`,
        })
        .where(
          and(
            eq(progress.userId, userId),
            eq(progress.topic, targetSession.topic),
            sql`EXISTS (SELECT 1 FROM ${sessions} WHERE ${remainingCondition})`
          )
        ),
      db
        .delete(progress)
        .where(
          and(
            eq(progress.userId, userId),
            eq(progress.topic, targetSession.topic),
            sql`NOT EXISTS (SELECT 1 FROM ${sessions} WHERE ${remainingCondition})`
          )
        ),
    ]);

    return NextResponse.json({ success: true });
  } catch (error) {
    return handleRouteError("[SESSIONS_DELETE_ERROR]", error);
  }
}
