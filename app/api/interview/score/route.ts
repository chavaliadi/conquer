import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { sessions, messages, progress } from "@/lib/db/schema";
import { eq, and, asc } from "drizzle-orm";
import { getChatCompletion } from "@/lib/ai/provider";
import { advanceConceptGraph, mergeProfileStateDelta, resolveCanonicalConceptKey } from "@/lib/ai/graphs";
import {
  blendAnswerScore,
  clearResolvedWeakAreas,
  computeAdaptiveDifficulty,
  computeCodeScore,
  computeLengthScore,
  computeStarScore,
  detectQuestionMode,
  evaluateFastPath,
  parseAnswerEvaluation,
} from "@/lib/ai/scoring";
import { apiError, handleRouteError, parseJsonBody, validationError } from "@/lib/api/errors";
import { scorePostSchema } from "@/lib/validation/schemas";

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

    const parsed = scorePostSchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const { sessionId, turnNumber } = parsed.data;

    // Verify session
    const [session] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.id, sessionId));

    if (!session || session.userId !== userId) {
      return apiError(404, "not_found", "Session not found or access denied");
    }

    // Find candidate's answer at turnNumber
    const [userMessage] = await db
      .select()
      .from(messages)
      .where(and(eq(messages.sessionId, sessionId), eq(messages.turnNumber, turnNumber)));

    if (!userMessage || userMessage.role !== "user") {
      return apiError(404, "not_found", "Message not found or invalid turn");
    }

    const rawResponse = userMessage.content.trim();

    // 1. FAST PATH: Low-effort responses / greetings / blank answers
    const fastPath = evaluateFastPath(rawResponse);
    if (fastPath.isFastPath) {
      const score = fastPath.score;
      const feedback = fastPath.feedback;

      // Refusals / deferrals participate in adaptive difficulty and concept regression so a
      // struggling candidate is not pinned on Hard; pure greetings do not penalize progress.
      if (!fastPath.isGreeting) {
        const pastUserScores = await db
          .select({ answerScore: messages.answerScore })
          .from(messages)
          .where(and(eq(messages.sessionId, sessionId), eq(messages.role, "user")))
          .orderBy(asc(messages.createdAt));

        const activeScores = pastUserScores
          .map((m) => m.answerScore)
          .filter((s) => s !== null && s !== undefined) as number[];
        activeScores.push(score);

        const nextDifficulty = computeAdaptiveDifficulty(
          activeScores,
          session.activeDifficulty || session.difficulty
        );
        const completedList = Array.isArray(session.completedConcepts)
          ? (session.completedConcepts as string[])
          : [];
        const { nextConcept, completedConcepts: updatedCompleted } = advanceConceptGraph(
          session.topic,
          session.currentConcept,
          score,
          completedList
        );

        await db
          .update(sessions)
          .set({
            activeDifficulty: nextDifficulty,
            currentConcept: nextConcept,
            completedConcepts: updatedCompleted,
            updatedAt: new Date(),
          })
          .where(eq(sessions.id, sessionId));
      }

      // Update message record
      await db
        .update(messages)
        .set({
          answerScore: score,
          feedback: feedback,
        })
        .where(eq(messages.id, userMessage.id));

      return NextResponse.json({
        messageId: userMessage.id,
        score,
        feedback,
      });
    }

    // Find preceding question at turnNumber - 1 (assistant)
    const [questionMessage] = await db
      .select()
      .from(messages)
      .where(and(eq(messages.sessionId, sessionId), eq(messages.turnNumber, turnNumber - 1)));

    const questionContent = questionMessage?.content || "Introduce yourself and state your track.";

    // 2. DETERMINISTIC METRICS
    const lengthScore = computeLengthScore(rawResponse);
    const { isBehavioral, isTechnical, asksForCode } = detectQuestionMode(
      session.topic,
      questionContent
    );
    const starScore = isBehavioral ? computeStarScore(rawResponse) : 0.0;
    const codeScore = computeCodeScore(rawResponse, isTechnical, asksForCode);

    // 3. ADVANCED LLM GRADING via Gateway (retry once on malformed JSON; never fabricate 5.0)
    const graderSystemPrompt =
      "You are a technical lead scoring a candidate's response to an interviewer's question. Rate the response from 0.0 to 10.0 based on technical depth, specificity, and correctness. Use the following strict rubric:\n- 0.0 to 1.0: Response is empty, whitespace, gibberish/random characters, or explicitly states 'I don't know', 'no idea', or completely defers/refuses to answer.\n- 1.0 to 4.0: Response is highly vague, completely off-topic, or misses the core question entirely.\n- 4.0 to 6.0: Candidate gives a basic, high-level answer but lacks any technical depth, specific terminology, or details.\n- 6.0 to 8.0: Good answer that addresses the question with appropriate terminology and correct concepts, but lacks deep architectural trade-offs or scalability considerations.\n- 8.0 to 10.0: Excellent answer displaying deep understanding, correct terminology, specific examples, and explicit trade-offs.\n\nBe highly rigorous. If the response contains code, evaluate if the code is correct or if it contains syntax/logical issues. If the question is about a sorted array and the candidate checks adjacent indices, that is correct. If they use unordered_set for unsorted arrays, that is correct.\n\nAlso evaluate the candidate's performance on this specific concept and return a profile delta update. Return ONLY a JSON object:\n{\n  \"score\": 7.5,\n  \"feedback\": \"Good use of pagination, but mention index design.\",\n  \"profileDelta\": {\n    \"skill\": \"ConceptName\",\n    \"status\": \"Strong\" | \"Average\" | \"Weak\",\n    \"reason\": \"Candidate understands indexing trade-offs but needs to consider write performance.\"\n  }\n}";
    const graderUserPrompt = `Interviewer Question:\n"${questionContent}"\n\nCandidate Response:\n"${rawResponse}"`;

    const scoringResponse = await getChatCompletion({
      modelType: "PRIMARY",
      messages: [
        { role: "system", content: graderSystemPrompt },
        { role: "user", content: graderUserPrompt },
      ],
      responseFormat: "json_object",
    });

    let parsedResult = parseAnswerEvaluation(scoringResponse.content);
    if (!parsedResult) {
      console.warn("[SCORE_PARSE_RETRY] Retrying malformed score output with stricter prompt");
      const retryResponse = await getChatCompletion({
        modelType: "PRIMARY",
        messages: [
          {
            role: "system",
            content: `${graderSystemPrompt}\n\nSTRICT OUTPUT REQUIREMENT: Your previous response was not valid JSON. Return ONLY one raw JSON object with numeric score (0.0-10.0), string feedback, and profileDelta. Do not include markdown fences or any extra text.`,
          },
          { role: "user", content: graderUserPrompt },
        ],
        responseFormat: "json_object",
      });
      parsedResult = parseAnswerEvaluation(retryResponse.content);
    }

    if (!parsedResult) {
      console.error("[SCORE_PARSE_ERROR] Evaluation failed after retry");
      return NextResponse.json({
        messageId: userMessage.id,
        score: null,
        feedback: null,
        evaluationFailed: true,
      });
    }

    const llmScore = parsedResult.score;
    const feedback = parsedResult.feedback;

    // 4. SCORE BLENDING
    const score = blendAnswerScore({
      llmScore,
      lengthScore,
      starScore,
      codeScore,
      isBehavioral,
      isTechnical,
      asksForCode,
    });

    // 5. ADAPTIVE ENGINE: DYNAMIC DIFFICULTY & GRAPH TRANSITION
    
    // 5a. Running average difficulty update
    const pastUserScores = await db
      .select({ answerScore: messages.answerScore })
      .from(messages)
      .where(and(eq(messages.sessionId, sessionId), eq(messages.role, "user")))
      .orderBy(asc(messages.createdAt));

    const activeScores = pastUserScores
      .map((m) => m.answerScore)
      .filter((s) => s !== null && s !== undefined) as number[];

    activeScores.push(score);
    const nextDifficulty = computeAdaptiveDifficulty(
      activeScores,
      session.activeDifficulty || session.difficulty
    );
    if (nextDifficulty !== (session.activeDifficulty || session.difficulty)) {
      console.log(
        `[DYNAMIC_DIFFICULTY] Adjusted difficulty from ${session.activeDifficulty} to ${nextDifficulty}`
      );
    }

    // 5b. Concept Graph Transition routing
    const completedBefore = Array.isArray(session.completedConcepts)
      ? (session.completedConcepts as string[])
      : [];
    const { nextConcept, completedConcepts: completedList } = advanceConceptGraph(
      session.topic,
      session.currentConcept,
      score,
      completedBefore
    );

    if (session.currentConcept && score >= 7.0) {
      console.log(
        `[CONCEPT_TRANSITION] Concept ${session.currentConcept} completed. Next: ${nextConcept ?? "exhausted"}`
      );
    } else if (session.currentConcept && score < 5.0) {
      console.log(
        `[CONCEPT_TRANSITION] Struggled on ${session.currentConcept}. Stay or regress: ${nextConcept}`
      );
    }

    // 5c. Merge profile delta into Session Memory (constrained to canonical TRACK_GRAPHS keys)
    const delta = parsedResult.profileDelta;
    const currentProfile = mergeProfileStateDelta({
      currentProfile: session.profileState,
      topic: session.topic,
      currentConcept: session.currentConcept,
      delta,
    });

    // Update session record in DB
    await db
      .update(sessions)
      .set({
        activeDifficulty: nextDifficulty,
        currentConcept: nextConcept,
        completedConcepts: completedList,
        profileState: currentProfile,
        updatedAt: new Date(),
      })
      .where(eq(sessions.id, sessionId));

    // If the candidate scored >= 7.0 or demonstrated Strong mastery, clear resolved gaps immediately.
    if (score >= 7.0) {
      const resolvedConcepts: string[] = [];
      if (session.currentConcept) resolvedConcepts.push(session.currentConcept);
      if (delta?.status === "Strong" && typeof delta.skill === "string") {
        const canonical = resolveCanonicalConceptKey(
          session.topic,
          delta.skill,
          session.currentConcept
        );
        if (canonical) resolvedConcepts.push(canonical);
      }

      if (resolvedConcepts.length > 0) {
        const [existingProgress] = await db
          .select()
          .from(progress)
          .where(and(eq(progress.userId, userId), eq(progress.topic, session.topic)));
        if (existingProgress && Array.isArray(existingProgress.weakAreas)) {
          const existingWeak = existingProgress.weakAreas as string[];
          const clearedWeak = clearResolvedWeakAreas(existingWeak, resolvedConcepts);
          if (clearedWeak.length !== existingWeak.length) {
            await db
              .update(progress)
              .set({ weakAreas: clearedWeak })
              .where(eq(progress.id, existingProgress.id));
          }
        }
      }
    }

    // Update message record
    await db
      .update(messages)
      .set({
        answerScore: score,
        feedback: feedback,
      })
      .where(eq(messages.id, userMessage.id));

    return NextResponse.json({
      messageId: userMessage.id,
      score,
      feedback,
    });
  } catch (error) {
    return handleRouteError("[INTERVIEW_SCORE_ERROR]", error);
  }
}
