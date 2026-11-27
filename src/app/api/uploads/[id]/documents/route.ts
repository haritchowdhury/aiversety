import { NextRequest, NextResponse } from "next/server";
import db from "@/lib/db/db";
import { auth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: uploadId } = await params;
    if (!uploadId || uploadId === "undefined") {
      return NextResponse.json(
        { error: "Upload ID is required" },
        { status: 400 }
      );
    }

    // Fetch classroom + document metadata in a single query (excluding bulky content)
    const upload = await db.upload.findUnique({
      where: { id: uploadId },
      select: {
        id: true,
        userId: true,
        private: true,
        isDeleted: true,
        documents: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            uploadId: true,
            name: true,
            sourceType: true,
            sourceUrl: true,
            pageCount: true,
            charCount: true,
            processingStatus: true,
            errorMessage: true,
            createdAt: true,
          },
        },
      },
    });

    if (!upload || upload.isDeleted) {
      return NextResponse.json({ error: "Upload not found" }, { status: 404 });
    }

    // Everyone can access documents for public classrooms; only owner for private classrooms
    if (upload.private) {
      const session = await auth();
      const currentUserId = session?.user?.id ? String(session.user.id) : null;
      if (!currentUserId) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      if (upload.userId !== currentUserId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    return NextResponse.json({
      documents: upload.documents.map((doc) => ({
        ...doc,
        createdAt: doc.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("[Documents List API] Error fetching documents:", error);
    return NextResponse.json(
      { error: "Failed to fetch documents" },
      { status: 500 }
    );
  }
}
