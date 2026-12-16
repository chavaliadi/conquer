import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { sessions, messages } from "@/lib/db/schema";
import { eq, and, asc } from "drizzle-orm";
import { getChatCompletion } from "@/lib/ai/provider";
import { getNextConceptNode } from "@/lib/ai/graphs";
import {
  blendAnswerScore,
  cleanJsonString,
  computeCodeScore,
  computeLengthScore,
  computeStarScore,
  detectQuestionMode,
  evaluateFastPath,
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

    // 3. ADVANCED LLM GRADING (Llama 3.3 70B via Gateway)
    const scoringResponse = await getChatCompletion({
      modelType: "PRIMARY",
      messages: [
        {
          role: "system",
          content:
            "You are a technical lead scoring a candidate's response to an interviewer's question. Rate the response from 0.0 to 10.0 based on technical depth, specificity, and correctness. Use the following strict rubric:\n- 0.0 to 1.0: Response is empty, whitespace, gibberish/random characters, or explicitly states 'I don't know', 'no idea', or completely defers/refuses to answer.\n- 1.0 to 4.0: Response is highly vague, completely off-topic, or misses the core question entirely.\n- 4.0 to 6.0: Candidate gives a basic, high-level answer but lacks any technical depth, specific terminology, or details.\n- 6.0 to 8.0: Good answer that addresses the question with appropriate terminology and correct concepts, but lacks deep architectural trade-offs or scalability considerations.\n- 8.0 to 10.0: Excellent answer displaying deep understanding, correct terminology, specific examples, and explicit trade-offs.\n\nBe highly rigorous. If the response contains code, evaluate if the code is correct or if it contains syntax/logical issues. If the question is about a sorted array and the candidate checks adjacent indices, that is correct. If they use unordered_set for unsorted arrays, that is correct.\n\nAlso evaluate the candidate's performance on this specific concept and return a profile delta update. Return ONLY a JSON object:\n{\n  \"score\": 7.5,\n  \"feedback\": \"Good use of pagination, but mention index design.\",\n  \"profileDelta\": {\n    \"skill\": \"ConceptName\",\n    \"status\": \"Strong\" | \"Average\" | \"Weak\",\n    \"reason\": \"Candidate understands indexing trade-offs but needs to consider write performance.\"\n  }\n}",
        },
        {
          role: "user",
          content: `Interviewer Question:\n"${questionContent}"\n\nCandidate Response:\n"${rawResponse}"`,
        },
      ],
      responseFormat: "json_object",
    });

    const output = scoringResponse.content;
    let parsedResult;
    try {
      const cleaned = cleanJsonString(output);
      parsedResult = JSON.parse(cleaned);
    } catch (err) {
      console.error("[SCORE_PARSE_ERROR] Raw output:", output, err);
      parsedResult = {
        score: 5.0,
        feedback: "Could not evaluate response scoring.",
        profileDelta: {
          skill: session.currentConcept || "General",
          status: "Average",
          reason: "Completed question assessment turn."
        }
      };
    }

    const llmScore = parseFloat(parsedResult.score) || 0.0;
    const feedback = parsedResult.feedback || "";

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
    const lastTwoScores = activeScores.slice(-2);
    const runningAverage = lastTwoScores.length > 0
      ? lastTwoScores.reduce((sum, val) => sum + val, 0) / lastTwoScores.length
      : score;

    let nextDifficulty = session.activeDifficulty || session.difficulty;
    if (lastTwoScores.length >= 2) {
      if (runningAverage >= 8.0 && nextDifficulty !== "Hard") {
        nextDifficulty = nextDifficulty === "Easy" ? "Medium" : "Hard";
        console.log(`[DYNAMIC_DIFFICULTY] Upgrading difficulty from ${session.activeDifficulty} to ${nextDifficulty}`);
      } else if (runningAverage < 5.0 && nextDifficulty !== "Easy") {
        nextDifficulty = nextDifficulty === "Hard" ? "Medium" : "Easy";
        console.log(`[DYNAMIC_DIFFICULTY] Downgrading difficulty from ${session.activeDifficulty} to ${nextDifficulty}`);
      }
    }

    // 5b. Concept Graph Transition routing
    let nextConcept = session.currentConcept;
    let completedList = Array.isArray(session.completedConcepts) ? (session.completedConcepts as string[]) : [];

    if (session.currentConcept) {
      nextConcept = getNextConceptNode(session.topic, session.currentConcept, score, completedList);
      if (nextConcept !== session.currentConcept && score >= 7.0) {
        completedList = Array.from(new Set([...completedList, session.currentConcept]));
        console.log(`[CONCEPT_TRANSITION] Concept ${session.currentConcept} completed. Next: ${nextConcept}`);
      } else if (score < 5.0) {
        console.log(`[CONCEPT_TRANSITION] Struggled on ${session.currentConcept}. Stay or regress: ${nextConcept}`);
      }
    }

    // 5c. Merge profile delta into Session Memory (profileState)
    const currentProfile = typeof session.profileState === "object" && session.profileState !== null
      ? { ...(session.profileState as Record<string, any>) }
      : {};

    const delta = parsedResult.profileDelta;
    if (delta && delta.skill) {
      currentProfile[delta.skill] = {
        status: delta.status || "Average",
        reason: delta.reason || "",
        updatedAt: new Date().toISOString(),
      };
    }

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
