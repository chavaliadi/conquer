import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { sessions } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { apiError, handleRouteError, parseJsonBody, validationError } from "@/lib/api/errors";
import { publicVisibilitySchema, uuidSchema } from "@/lib/validation/schemas";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return apiError(401, "unauthorized", "Unauthorized");
    }

    const rawParams = await params;
    const parsedParams = z.object({ sessionId: uuidSchema }).safeParse(rawParams);
    if (!parsedParams.success) {
      return validationError(parsedParams.error);
    }

    const bodyResult = await parseJsonBody(req);
    if (!bodyResult.ok) {
      return bodyResult.response;
    }

    const parsedBody = publicVisibilitySchema.safeParse(bodyResult.data);
    if (!parsedBody.success) {
      return validationError(parsedBody.error);
    }

    const { sessionId } = parsedParams.data;
    const { isPublic } = parsedBody.data;

    const [updatedSession] = await db
      .update(sessions)
      .set({
        isPublic,
        updatedAt: new Date(),
      })
      .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)))
      .returning();

    if (!updatedSession) {
      return apiError(404, "not_found", "Session not found or access denied");
    }

    return NextResponse.json(updatedSession);
  } catch (error) {
    return handleRouteError("[PUBLIC_PATCH_ERROR]", error);
  }
}
