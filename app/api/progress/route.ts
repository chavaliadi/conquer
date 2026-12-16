import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { progress } from "@/lib/db/schema";
import { eq, desc } from "drizzle-orm";
import { apiError, handleRouteError } from "@/lib/api/errors";

export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) {
      return apiError(401, "unauthorized", "Unauthorized");
    }

    const userProgress = await db
      .select()
      .from(progress)
      .where(eq(progress.userId, userId))
      .orderBy(desc(progress.lastPracticed));

    return NextResponse.json(userProgress);
  } catch (error) {
    return handleRouteError("[PROGRESS_GET_ERROR]", error);
  }
}
