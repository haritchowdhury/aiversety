export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 60;
// api/scraper/route.ts
import { NextRequest, NextResponse } from "next/server";
import { z, ZodError } from "zod";
import db from "@/lib/db/db";
import { v4 as uuid } from "uuid";
import { auth } from "@/lib/auth";
import { uploadValidator } from "@/lib/validation/upload-validation";
import { publishUrlScraperJob } from "@/lib/qstash";
import { DocumentSourceType, ProcessingStatus } from "@prisma/client";
import { deriveUrlDocumentName } from "@/lib/document-utils";

const urlSchema = z.object({
  url: z.string().url(),
  namespace: z.string(),
  sharable: z.string(),
  name: z.string().optional(),
  description: z.string().optional(),
});

export async function POST(request: NextRequest) {
  const body = await request.json();
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = String(session.user.id);
  let uploadId: string | undefined;
  let documentId: string | undefined;
  let isNewUpload = false;

  try {
    let { url, namespace, sharable, name, description } = urlSchema.parse(body);

    // Use the validation service
    const validationResult = await uploadValidator.validateAll({
      userId,
      userEmail: session?.user.email,
      // Uncomment these to enable validation:
      // skipRateLimit: false,
      // skipSpaceLimit: false,
      // skipPageLimit: true, // Page limit doesn't apply to URL scraping
      // Comment these out to disable validation:
      skipRateLimit: true,
      skipSpaceLimit: true,
      skipPageLimit: true,
    });

    if (!validationResult.isValid) {
      return validationResult.error;
    }

    uploadId = namespace;
    const initialDocName = deriveUrlDocumentName(url);

    // Create new classroom or verify ownership of existing classroom
    if (!namespace || namespace === "undefined") {
      const createdUpload = await db.upload.create({
        data: {
          id: uuid(),
          timeStarted: new Date(),
          name: name?.trim() || initialDocName,
          description: description || "",
          userId: userId,
          private: sharable === "false",
          isDeleted: false,
          processingStatus: ProcessingStatus.PENDING,
        },
      });

      uploadId = createdUpload.id;
      namespace = uploadId;
      isNewUpload = true;
    } else {
      uploadId = namespace;
      const existingUpload = await db.upload.findUnique({
        where: { id: uploadId },
        select: { id: true, userId: true, isDeleted: true },
      });

      if (!existingUpload || existingUpload.isDeleted) {
        return NextResponse.json({ error: "Upload not found" }, { status: 404 });
      }
      if (existingUpload.userId !== userId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    // Create per-document record (worker will update name with page title if available)
    const createdDocument = await db.uploadDocument.create({
      data: {
        uploadId,
        name: initialDocName,
        sourceType: DocumentSourceType.URL,
        sourceUrl: url,
        content: "",
        contentFormat: "markdown",
        processingStatus: ProcessingStatus.PENDING,
      },
    });
    documentId = createdDocument.id;

    // Publish background job to QStash
    await publishUrlScraperJob({
      type: "url",
      uploadId,
      documentId,
      userId,
      url,
    });

    // Increment request count
    await uploadValidator.incrementRequestCount(userId);

    // Return 202 Accepted with uploadId & documentId
    return NextResponse.json(
      {
        uploadId,
        documentId,
        status: "processing",
        message: "URL scraping started. Processing in background.",
      },
      { status: 202 }
    );
  } catch (error) {
    console.error("Scraper error:", error);

    // Clean up on error
    if (uploadId && isNewUpload) {
      try {
        await db.upload.delete({ where: { id: uploadId } });
      } catch (deleteErr) {
        console.error("Failed to clean up failed upload:", deleteErr);
      }
    } else if (documentId) {
      try {
        await db.uploadDocument.delete({ where: { id: documentId } });
      } catch (deleteErr) {
        console.error("Failed to clean up failed document:", deleteErr);
      }
    }

    // Check if it's a Zod validation error
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: error.errors,
        },
        { status: 400 }
      );
    } else {
      return NextResponse.json(
        {
          error: "Failed to start URL scraping",
          details: error instanceof Error ? error.message : "Unknown error",
        },
        { status: 500 }
      );
    }
  }
}
