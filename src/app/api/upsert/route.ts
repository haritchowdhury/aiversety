// api/upsert/route.ts
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db/db";
import { v4 as uuid } from "uuid";
import { auth } from "@/lib/auth";
import { uploadValidator } from "@/lib/validation/upload-validation";
import { uploadPdfToBlob, deleteBlobFile } from "@/lib/blob-storage";
import { publishPdfJob, publishDeleteJob } from "@/lib/qstash";
import { DocumentSourceType, ProcessingStatus } from "@prisma/client";
import { getPdfPageCount } from "@/lib/pdf-extractor";

/*
 * Endpoint to create a chat room (or add a PDF to an existing one) with background processing
 */
export async function POST(request: NextRequest) {
  const data = await request.formData();
  let namespace = data.get("namespace") as string;
  const personal = data.get("private") as string;
  const customName = data.get("name") as string;
  const description = data.get("description") as string;

  let uploadId: string | undefined;
  let documentId: string | undefined;
  let isNewUpload = false;

  const file = data.get("file") as File | null;

  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = String(session.user.id);

  if (!file) {
    return NextResponse.json({ error: "PDF file is required" }, { status: 400 });
  }

  const baseName = file.name.replace(/\.[^/.]+$/, "").trim() || "Untitled PDF";

  // Lightweight validation: verify valid PDF and count pages
  let pageCount = 0;
  try {
    const arrayBuffer = await file.arrayBuffer();
    pageCount = await getPdfPageCount(new Uint8Array(arrayBuffer));
  } catch (pdfErr) {
    console.error("Invalid PDF upload:", pdfErr);
    return NextResponse.json(
      { error: "Unable to read PDF file. Please upload a valid PDF." },
      { status: 400 }
    );
  }

  // Use the validation service
  const validationResult = await uploadValidator.validateAll({
    userId,
    userEmail: session?.user.email,
    docsLength: pageCount,
    // Uncomment these to enable validation:
    // skipRateLimit: false,
    // skipSpaceLimit: false,
    // skipPageLimit: false,
    // Comment these out to disable validation:
    skipRateLimit: true,
    skipSpaceLimit: true,
    skipPageLimit: true,
  });

  if (!validationResult.isValid) {
    return validationResult.error;
  }

  uploadId = namespace;

  try {
    // Create new classroom or verify ownership of existing classroom
    if (!namespace || namespace === "undefined") {
      const createdUpload = await db.upload.create({
        data: {
          id: uuid(),
          timeStarted: new Date(),
          name: customName?.trim() || baseName,
          description: description || "",
          userId: userId,
          private: personal === "true",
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

    // Create per-document record (display name = filename only)
    const createdDocument = await db.uploadDocument.create({
      data: {
        uploadId,
        name: baseName,
        sourceType: DocumentSourceType.PDF,
        content: "",
        contentFormat: "markdown",
        pageCount,
        processingStatus: ProcessingStatus.PENDING,
      },
    });
    documentId = createdDocument.id;

    // Upload PDF to temporary blob storage keyed by documentId to prevent collisions
    await uploadPdfToBlob(file, documentId);

    // Publish background job to QStash
    await publishPdfJob({
      type: "pdf",
      uploadId,
      documentId,
      userId,
      fileName: baseName,
    });

    // Increment request count
    await uploadValidator.incrementRequestCount(userId);

    // Return 202 Accepted with uploadId & documentId
    return NextResponse.json(
      {
        uploadId,
        documentId,
        status: "processing",
        message: "Upload started. Processing in background.",
      },
      { status: 202 }
    );
  } catch (err) {
    console.error("Upload error:", err);

    if (documentId) {
      await deleteBlobFile(documentId);
    }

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

    return NextResponse.json(
      {
        error: "Failed to start upload processing",
        details: err instanceof Error ? err.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

/*
 * Endpoint to delete a chat room including Redis Cache
 * Uses QStash for background processing
 */
export async function DELETE(request: Request) {
  const { upload, type } = await request.json();
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const sessionId = upload + "_" + session.user.id;

    const Upload = await db.upload.findFirst({
      where: { id: upload },
    });

    if (!Upload) {
      return NextResponse.json({ error: "Upload not found" }, { status: 404 });
    }

    if (session.user.id !== Upload.userId) {
      return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    }

    // Mark as deleted immediately in database
    if (type === "delete") {
      await db.upload.update({
        where: {
          id: upload,
        },
        data: {
          isDeleted: true,
        },
      });
    }

    // Publish deletion job to QStash for background processing
    await publishDeleteJob({
      type: "delete",
      uploadId: upload,
      userId: session.user.id,
      sessionId,
    });

    // Return 202 Accepted - deletion is processing in background
    return NextResponse.json(
      {
        uploadId: upload,
        status: "deleting",
        message: "Deletion started. Processing in background.",
        userId: session.user.id,
      },
      { status: 202 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Deletion failed" },
      { status: 500 }
    );
  }
}
