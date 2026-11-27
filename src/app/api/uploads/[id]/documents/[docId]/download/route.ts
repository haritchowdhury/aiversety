import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db/db";
import { auth } from "@/lib/auth";
import { ProcessingStatus } from "@prisma/client";
import { generateFormattedPdf } from "@/lib/pdf-generator";
import { buildPdfDownloadFilenames } from "@/lib/document-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; docId: string }> }
) {
  const startedAt = Date.now();
  try {
    const { id: uploadId, docId } = await params;

    if (!uploadId || uploadId === "undefined" || !docId) {
      return NextResponse.json(
        { error: "Upload ID and Document ID are required" },
        { status: 400 }
      );
    }

    // Fetch document + parent classroom in a single DB round-trip
    const document = await db.uploadDocument.findFirst({
      where: {
        id: docId,
        uploadId,
      },
      select: {
        id: true,
        name: true,
        sourceType: true,
        sourceUrl: true,
        content: true,
        processingStatus: true,
        createdAt: true,
        upload: {
          select: {
            id: true,
            name: true,
            userId: true,
            private: true,
            isDeleted: true,
          },
        },
      },
    });
    const dbMs = Date.now() - startedAt;

    if (!document || !document.upload || document.upload.isDeleted) {
      return NextResponse.json(
        { error: "Document not found" },
        { status: 404 }
      );
    }

    // Everyone can download from public classrooms (skip auth DB round-trip);
    // only owner can download from private classrooms
    if (document.upload.private) {
      const session = await auth();
      const currentUserId = session?.user?.id ? String(session.user.id) : null;
      if (!currentUserId) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      if (document.upload.userId !== currentUserId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    if (document.processingStatus !== ProcessingStatus.COMPLETED) {
      const msg =
        document.processingStatus === ProcessingStatus.FAILED
          ? "Document failed to process and cannot be downloaded"
          : "Document is still processing. Please wait a moment.";
      return NextResponse.json({ error: msg }, { status: 409 });
    }

    const pdfStart = Date.now();
    const pdfBuffer = await generateFormattedPdf({
      title: document.name,
      classroomName: document.upload.name,
      markdown: document.content,
      sourceUrl: document.sourceUrl,
      createdAt: document.createdAt,
    });
    const pdfMs = Date.now() - pdfStart;

    console.log(
      `[Document Download API] doc=${docId} db=${dbMs}ms pdf=${pdfMs}ms bytes=${pdfBuffer.length}`
    );

    const { contentDisposition } = buildPdfDownloadFilenames(
      document.upload.name,
      document.name
    );

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDisposition,
        "Content-Length": String(pdfBuffer.length),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[Document Download API] Error generating PDF:", error);
    return NextResponse.json(
      { error: "Failed to generate PDF document" },
      { status: 500 }
    );
  }
}
