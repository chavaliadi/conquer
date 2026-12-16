import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { apiError, handleRouteError } from "@/lib/api/errors";

// Force Node.js runtime — unpdf works in both edge and node, keeping nodejs to match previous database connection setup
export const runtime = "nodejs";

async function parsePdf(buffer: Buffer): Promise<string> {
  const { getDocumentProxy, extractText } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: true });
  return text;
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return apiError(401, "unauthorized", "Unauthorized");
    }

    const formData = await req.formData();
    const entry = formData.get("resume");
    const file = entry instanceof File ? entry : null;

    if (!file) {
      return apiError(400, "bad_request", "No file provided");
    }

    if (file.type !== "application/pdf") {
      return apiError(400, "validation_error", "Only PDF files are accepted", {
        resume: ["Only PDF files are accepted"],
      });
    }

    // 5MB max size guard
    if (file.size > 5 * 1024 * 1024) {
      return apiError(400, "validation_error", "File too large. Maximum 5MB.", {
        resume: ["File too large. Maximum 5MB."],
      });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    let resumeText: string;
    try {
      resumeText = await parsePdf(buffer);
    } catch (parseError) {
      console.error("[PDF_PARSE_ERROR]", parseError);
      return apiError(
        422,
        "unprocessable_entity",
        "Failed to extract text from PDF. Ensure it is a text-based PDF."
      );
    }

    if (!resumeText || resumeText.trim().length < 50) {
      return apiError(
        422,
        "unprocessable_entity",
        "The PDF appears to have no readable text content."
      );
    }

    // Upsert user and attach resume fields
    await db
      .insert(users)
      .values({
        id: userId,
        email: "",
        resumeText: resumeText.trim(),
        resumeFileName: file.name,
        resumeUploadedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.id,
        set: {
          resumeText: resumeText.trim(),
          resumeFileName: file.name,
          resumeUploadedAt: new Date(),
          updatedAt: new Date(),
        },
      });

    return NextResponse.json({
      success: true,
      fileName: file.name,
      charCount: resumeText.trim().length,
    });
  } catch (error) {
    return handleRouteError("[RESUME_UPLOAD_ERROR]", error);
  }
}

export async function DELETE() {
  try {
    const { userId } = await auth();
    if (!userId) {
      return apiError(401, "unauthorized", "Unauthorized");
    }

    await db
      .update(users)
      .set({
        resumeText: null,
        resumeFileName: null,
        resumeUploadedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    return NextResponse.json({ success: true });
  } catch (error) {
    return handleRouteError("[RESUME_DELETE_ERROR]", error);
  }
}

export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) {
      return apiError(401, "unauthorized", "Unauthorized");
    }

    const [user] = await db.select().from(users).where(eq(users.id, userId));

    if (!user) {
      return NextResponse.json({ hasResume: false });
    }

    return NextResponse.json({
      hasResume: !!user.resumeText,
      fileName: user.resumeFileName || null,
      uploadedAt: user.resumeUploadedAt || null,
    });
  } catch (error) {
    return handleRouteError("[RESUME_GET_ERROR]", error);
  }
}
