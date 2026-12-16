import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { sessions, messages, users, progress } from "@/lib/db/schema";
import { eq, asc, and } from "drizzle-orm";
import { getInterviewerPrompt } from "@/lib/prompts/interviewer";
import { getChatCompletion, getStreamCompletion } from "@/lib/ai/provider";
import { TRACK_GRAPHS } from "@/lib/ai/graphs";
import { apiError, handleRouteError, parseJsonBody, validationError } from "@/lib/api/errors";
import { interviewPostSchema, uuidSchema } from "@/lib/validation/schemas";
import { z } from "zod";

export const maxDuration = 60;

function getMessageText(message: any): string {
  if (!message) return "";
  if (typeof message.content === "string" && message.content) {
    return message.content;
  }
  if (Array.isArray(message.parts)) {
    return message.parts
      .filter((part: any) => part.type === "text")
      .map((part: any) => part.text)
      .join("");
  }
  return "";
}

export async function POST(req: Request) {
  try {
    // Budget the whole request, not each gateway call. maxDuration is 60s, and this
    // route can make two sequential model calls plus stream a body and write to the DB.
    const requestDeadline = Date.now() + 45_000;

    const { userId } = await auth();
    if (!userId) {
      return apiError(401, "unauthorized", "Unauthorized");
    }

    const bodyResult = await parseJsonBody(req);
    if (!bodyResult.ok) {
      return bodyResult.response;
    }

    const parsed = interviewPostSchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const { messages: chatMessages, sessionId, customPersona } = parsed.data;

    // Verify session belongs to user
    const [session] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.id, sessionId));

    if (!session || session.userId !== userId) {
      return apiError(404, "not_found", "Session not found or access denied");
    }

    if (session.status !== "ACTIVE") {
      return apiError(400, "bad_request", "Interview is already completed");
    }

    const lastMessage = chatMessages[chatMessages.length - 1];

    // Get previous messages from DB
    const history = await db
      .select()
      .from(messages)
      .where(eq(messages.sessionId, sessionId))
      .orderBy(asc(messages.createdAt));

    const userTurnNumber = history.length + 1;

    // Fetch user's resume for resume-aware prompting
    const [userRecord] = await db.select().from(users).where(eq(users.id, userId));
    const fullResumeText = userRecord?.resumeText || undefined;

    // Save user's message to DB
    await db.insert(messages).values({
      sessionId,
      role: "user",
      content: getMessageText(lastMessage),
      turnNumber: userTurnNumber,
    });

    if (session.mode === "QUICK_FIRE" && userTurnNumber >= 10) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode("[LIMIT_REACHED]"));
          controller.close();
        },
      });
      return new Response(stream, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
        },
      });
    }

    const allConversationMessages = [
      ...history,
      { role: "user", content: getMessageText(lastMessage) }
    ];

    let finalMessages: any[] = [];

    // Fetch weak areas if in WEAKNESS_TRAINER mode
    let weakAreas: string[] = [];
    if (session.mode === "WEAKNESS_TRAINER") {
      const [existingProgress] = await db
        .select()
        .from(progress)
        .where(and(eq(progress.userId, userId), eq(progress.topic, session.topic)));
      if (existingProgress && Array.isArray(existingProgress.weakAreas)) {
        weakAreas = existingProgress.weakAreas as string[];
      }
    }

    const activeDifficulty = session.activeDifficulty || session.difficulty;
    const currentConceptName = session.currentConcept;
    const graph = TRACK_GRAPHS[session.topic.toLowerCase().trim()];
    const activeConceptNode = graph && currentConceptName ? graph[currentConceptName] : undefined;

    const basePrompt = getInterviewerPrompt({
      topic: session.topic,
      difficulty: activeDifficulty,
      resumeText: session.isResumeAware ? fullResumeText : undefined,
      mode: session.mode as any,
      subTopic: session.subTopic,
      weakAreas,
      customPersona,
    });

    const conceptInstructions = activeConceptNode
      ? `\n\n### Active Concept to Probe: ${activeConceptNode.name}\nGuidelines: ${activeConceptNode.questionPrompt}\nAsk a question matching the active difficulty: ${activeDifficulty}.`
      : "";

    const profileStateStr = session.profileState && Object.keys(session.profileState).length > 0
      ? `\n\n### Running Candidate Skill Profile (State Memory):\n${JSON.stringify(session.profileState, null, 2)}\nUse this to shape your questioning, avoiding repetition of verified concepts and targeting identified weaknesses.`
      : "";

    const systemPrompt = `${basePrompt}${conceptInstructions}${profileStateStr}`;

    const systemMessage = { role: "system", content: systemPrompt };

    // Context Window Management: Summarize old turns if history is long
    if (allConversationMessages.length <= 6) {
      finalMessages = [
        systemMessage,
        ...allConversationMessages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      ];
    } else {
      // Split older conversation and the last 4 turns
      const olderMessages = allConversationMessages.slice(0, allConversationMessages.length - 4);
      const recentMessages = allConversationMessages.slice(allConversationMessages.length - 4);

      try {
        // Run a fast, non-streaming Llama 3.1 8B call to summarize history
        const summaryResponse = await getChatCompletion({
          modelType: "FAST",
          budgetMs: Math.min(10_000, requestDeadline - Date.now()),
          messages: [
            {
              role: "system",
              content:
                "You are an expert technical interviewer. Summarize the technical designs, decisions, code selections, or behavioral points made by the candidate in the following conversation history. Keep it to 2-3 sentences max. Do not add general meta-commentary.",
            },
            {
              role: "user",
              content: olderMessages
                .map((m) => `${m.role === "user" ? "Candidate" : "Interviewer"}: ${m.content}`)
                .join("\n"),
            },
          ],
        });

        const summaryText = summaryResponse.content;
        
        finalMessages = [
          systemMessage,
          {
            role: "system",
            content: `Summary of the conversation so far:\n${summaryText}`,
          },
          ...recentMessages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        ];
      } catch (e) {
        console.error("[SUMMARIZE_ERROR] Fallback to full history:", e);
        finalMessages = [
          systemMessage,
          ...allConversationMessages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        ];
      }
    }

    // Call LLM for the streaming turn
    const { stream: originalStream, provider, modelUsed } = await getStreamCompletion({
      modelType: session.mode === "QUICK_FIRE" ? "FAST" : "PRIMARY",
      budgetMs: Math.max(5_000, requestDeadline - Date.now()),
      messages: finalMessages,
    });
    console.log(
      `[INTERVIEW_STREAM] sessionId=${sessionId} turnNumber=${userTurnNumber + 1} provider=${provider} modelUsed=${modelUsed}`
    );

    let aiContent = "";
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const reader = originalStream.getReader();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const text = decoder.decode(value);
            aiContent += text;
            controller.enqueue(encoder.encode(text));
          }

          // On successful stream finish, persist AI response
          await db.insert(messages).values({
            sessionId,
            role: "assistant",
            content: aiContent,
            turnNumber: userTurnNumber + 1,
          });

          // Update total turns in session
          await db
            .update(sessions)
            .set({
              totalTurns: userTurnNumber + 1,
              updatedAt: new Date(),
            })
            .where(eq(sessions.id, sessionId));

        } catch (error) {
          console.error("[STREAM_WRITE_ERROR]", error);
          controller.error(error);
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
      },
    });
  } catch (error) {
    return handleRouteError("[INTERVIEW_POST_ERROR]", error);
  }
}

export async function GET(req: Request) {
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

    // Verify session belongs to user
    const [session] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.id, sessionId));

    if (!session || session.userId !== userId) {
      return apiError(404, "not_found", "Session not found or access denied");
    }

    // Load past messages
    const pastMessages = await db
      .select()
      .from(messages)
      .where(eq(messages.sessionId, sessionId))
      .orderBy(asc(messages.createdAt));

    return NextResponse.json(pastMessages);
  } catch (error) {
    return handleRouteError("[INTERVIEW_GET_ERROR]", error);
  }
}

