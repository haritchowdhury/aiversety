/**
 * QStash Worker Endpoint
 *
 * Handles background processing of PDF uploads, URL scraping, and deletions.
 * Extracts formatted Markdown (with hyperlinks) into UploadDocument and indexes
 * vectors + quiz topics into Upstash & Postgres.
 */

import { NextResponse } from "next/server";
import { Index } from "@upstash/vector";
import { Document } from "langchain/document";
import { verifyOrReturnError } from "@/lib/qstash-verify";
import { getPdfFromBlob, deleteBlobFile } from "@/lib/blob-storage";
import {
  updateUpstash,
  updateUpstashWithUrl,
  deleteUpstash,
} from "@/lib/upstash";
import { UploadJobPayload } from "@/lib/qstash";
import { scrapeWebpageRich } from "@/lib/cheerio";
import { extractPdfWithFormatting } from "@/lib/pdf-extractor";
import { deriveUrlDocumentName } from "@/lib/document-utils";
import db from "@/lib/db/db";
import { DocumentSourceType, ProcessingStatus } from "@prisma/client";
import { z } from "zod";

const UploadJobPayloadSchema = z.object({
  type: z.enum(["pdf", "url", "delete"]),
  uploadId: z.string().min(1),
  documentId: z.string().min(1).optional(),
  userId: z.string(),
  fileName: z.string().optional(),
  url: z.string().url().optional(),
  sessionId: z.string().optional(),
  description: z.string().max(1000).optional(),
});

// Initialize Upstash Vector index
const index = new Index({
  url: process.env.UPSTASH_VECTOR_REST_URL!,
  token: process.env.UPSTASH_VECTOR_REST_TOKEN!,
});

// Increase timeout for long-running processing
export const maxDuration = 60; // 1 minute

/**
 * POST handler - Process upload jobs
 */
export async function POST(request: Request) {
  let uploadId: string | undefined;
  let documentId: string | undefined;
  let parentWasAlreadyCompleted = false;

  try {
    // 1. Read the raw body for signature verification
    const body = await request.text();
    let payload: UploadJobPayload;

    try {
      const parsed = JSON.parse(body);
      const validation = UploadJobPayloadSchema.safeParse(parsed);

      if (!validation.success) {
        return NextResponse.json(
          { error: "Invalid payload", details: validation.error.errors },
          { status: 400 }
        );
      }

      payload = validation.data as UploadJobPayload;
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload" },
        { status: 400 }
      );
    }

    // 2. Verify QStash signature (skipped in dev mode)
    const errorResponse = await verifyOrReturnError(request, body);
    if (errorResponse) {
      return errorResponse;
    }

    // 3. Extract job details from validated payload
    uploadId = payload.uploadId;
    documentId = "documentId" in payload ? payload.documentId : undefined;
    const { type } = payload;

    console.log(
      `[Worker] Processing ${type} job for upload ${uploadId}${documentId ? ` (doc ${documentId})` : ""}`
    );

    if (type === "delete") {
      await processDelete(payload, index);
      console.log(`[Worker] Successfully deleted upload ${uploadId}`);
      return NextResponse.json({
        success: true,
        uploadId,
        message: "Deletion completed successfully",
      });
    }

    // 4. Inspect parent upload status so adding to an existing COMPLETED classroom
    // does not interrupt the live chat room
    const existingUpload = await db.upload.findUnique({
      where: { id: uploadId },
      select: { processingStatus: true, options: true, vectorCount: true },
    });

    parentWasAlreadyCompleted =
      existingUpload?.processingStatus === ProcessingStatus.COMPLETED;

    if (!parentWasAlreadyCompleted) {
      await db.upload.update({
        where: { id: uploadId },
        data: {
          processingStatus: ProcessingStatus.PROCESSING,
          processingStartedAt: new Date(),
        },
      });
    }

    if (documentId) {
      await db.uploadDocument.update({
        where: { id: documentId },
        data: {
          processingStatus: ProcessingStatus.PROCESSING,
          errorMessage: null,
        },
      });
    }

    // 5. Route to appropriate processor
    let topics: string[];
    let vectorCount = 0;

    if (type === "pdf") {
      const result = await processPdfUpload(payload, index);
      topics = result.topics;
      vectorCount = result.vectorCount;
    } else if (type === "url") {
      const result = await processUrlScraping(payload, index);
      topics = result.topics;
      vectorCount = result.vectorCount;
    } else {
      throw new Error(`Unknown job type: ${type}`);
    }

    // 6. Merge with existing topics and update parent Upload
    const foundUpload = await db.upload.findUnique({
      where: { id: uploadId },
      select: { options: true, vectorCount: true },
    });

    let existingTopics: string[] = [];
    if (foundUpload?.options) {
      try {
        existingTopics = JSON.parse(foundUpload.options as string);
      } catch (e) {
        console.warn("[Worker] Failed to parse existing topics:", e);
      }
    }

    const allTopics = [...new Set([...topics, ...existingTopics])];
    const filteredTopics = allTopics.filter((item) => typeof item === "string");
    const totalVectors = (foundUpload?.vectorCount || 0) + vectorCount;

    await db.upload.update({
      where: { id: uploadId },
      data: {
        processingStatus: ProcessingStatus.COMPLETED,
        processingCompletedAt: new Date(),
        vectorCount: totalVectors,
        options: JSON.stringify(filteredTopics),
      },
    });

    console.log(
      `[Worker] Successfully processed upload ${uploadId}, ${vectorCount} new vectors, ${filteredTopics.length} topics`
    );

    return NextResponse.json({
      success: true,
      uploadId,
      documentId,
      vectorCount: totalVectors,
      topicsCount: filteredTopics.length,
    });
  } catch (error) {
    console.error("[Worker] Error processing upload:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error occurred";

    // Mark per-document row as FAILED
    if (documentId) {
      try {
        await db.uploadDocument.update({
          where: { id: documentId },
          data: {
            processingStatus: ProcessingStatus.FAILED,
            errorMessage,
          },
        });
      } catch (dbError) {
        console.error(
          "[Worker] Failed to update document error status:",
          dbError
        );
      }
    }

    // Only fail the parent classroom if it wasn't already COMPLETED
    if (uploadId && !parentWasAlreadyCompleted) {
      try {
        await db.upload.update({
          where: { id: uploadId },
          data: {
            processingStatus: ProcessingStatus.FAILED,
            processingCompletedAt: new Date(),
            errorMessage,
          },
        });
      } catch (dbError) {
        console.error("[Worker] Failed to update error status:", dbError);
      }
    }

    const isDevMode = request.headers.get("x-dev-mode") === "true";
    if (isDevMode) {
      return NextResponse.json(
        {
          success: false,
          error: errorMessage,
        },
        { status: 500 }
      );
    }

    // In production, return 500 for QStash to retry
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}

/**
 * Process a PDF upload job: extract formatted Markdown + hyperlinks, save to DB,
 * and embed text into Upstash Vector.
 */
async function processPdfUpload(
  payload: UploadJobPayload & { type: "pdf" },
  index: Index
): Promise<{ topics: string[]; vectorCount: number }> {
  const { uploadId, documentId, userId, fileName } = payload;
  const storageKey = documentId || uploadId;

  console.log(`[Worker] Processing PDF: ${fileName}`);

  // 1. Retrieve PDF from blob storage
  const pdfBuffer = await getPdfFromBlob(storageKey);

  // 2. Extract formatted Markdown (with hyperlinks & styles) and per-page text
  const extracted = await extractPdfWithFormatting(pdfBuffer);

  console.log(
    `[Worker] Extracted PDF (${extracted.pageCount} pages, ${extracted.markdown.length} chars of Markdown)`
  );

  // 3. Build LangChain Document[] for vector indexing & citations
  const docs = extracted.pages
    .filter((p) => p.text.trim().length > 0)
    .map(
      (p) =>
        new Document({
          pageContent: p.text,
          metadata: {
            loc: { pageNumber: p.pageNumber },
            fileName,
          },
        })
    );

  // 4. Upsert embeddings & generate quiz topics
  const topics =
    docs.length > 0
      ? await updateUpstash(index, uploadId, docs, fileName, userId)
      : [];

  // 5. Persist formatted plaintext document and mark COMPLETED
  if (documentId) {
    await db.uploadDocument.update({
      where: { id: documentId },
      data: {
        content: extracted.markdown,
        contentFormat: "markdown",
        pageCount: extracted.pageCount,
        charCount: extracted.markdown.length,
        processingStatus: ProcessingStatus.COMPLETED,
        errorMessage: null,
      },
    });
  } else {
    await db.uploadDocument.create({
      data: {
        uploadId,
        name: fileName || "Untitled PDF",
        sourceType: DocumentSourceType.PDF,
        content: extracted.markdown,
        contentFormat: "markdown",
        pageCount: extracted.pageCount,
        charCount: extracted.markdown.length,
        processingStatus: ProcessingStatus.COMPLETED,
      },
    });
  }

  const vectorCount = docs.length * 2;

  // 6. Clean up temporary Redis blob
  await deleteBlobFile(storageKey);

  console.log(
    `[Worker] PDF processing complete, generated ${topics.length} topics`
  );

  return { topics, vectorCount };
}

/**
 * Process a URL scraping job: extract formatted Markdown + hyperlinks, save to DB,
 * and embed into Upstash Vector.
 */
async function processUrlScraping(
  payload: UploadJobPayload & { type: "url" },
  index: Index
): Promise<{ topics: string[]; vectorCount: number }> {
  const { uploadId, documentId, userId, url } = payload;

  console.log(`[Worker] Scraping URL: ${url}`);

  // 1. Scrape webpage into Markdown (with hyperlinks & formatting)
  const scraped = await scrapeWebpageRich(url);
  const resolvedName = deriveUrlDocumentName(url, scraped.title);

  // 2. Split into 7000-char chunks for Upstash Vector indexing
  const chunkSize = 7000;
  const textChunks: string[] = [];
  const sourceText = scraped.markdown;

  for (let i = 0; i < sourceText.length; i += chunkSize) {
    textChunks.push(sourceText.slice(i, i + chunkSize));
  }

  console.log(
    `[Worker] Split scraped content into ${textChunks.length} chunks`
  );

  // 3. Upsert embeddings & generate quiz topics
  const topics = await updateUpstashWithUrl(
    index,
    uploadId,
    textChunks,
    url,
    userId
  );

  // 4. Persist formatted Markdown document and mark COMPLETED
  if (documentId) {
    await db.uploadDocument.update({
      where: { id: documentId },
      data: {
        name: resolvedName,
        sourceUrl: url,
        content: scraped.markdown,
        contentFormat: "markdown",
        charCount: scraped.markdown.length,
        processingStatus: ProcessingStatus.COMPLETED,
        errorMessage: null,
      },
    });
  } else {
    await db.uploadDocument.create({
      data: {
        uploadId,
        name: resolvedName,
        sourceType: DocumentSourceType.URL,
        sourceUrl: url,
        content: scraped.markdown,
        contentFormat: "markdown",
        charCount: scraped.markdown.length,
        processingStatus: ProcessingStatus.COMPLETED,
      },
    });
  }

  const vectorCount = textChunks.length * 4;

  console.log(
    `[Worker] URL scraping complete, generated ${topics.length} topics`
  );

  return { topics, vectorCount };
}

/**
 * Process a deletion job
 */
async function processDelete(
  payload: UploadJobPayload & { type: "delete" },
  index: Index
): Promise<void> {
  const { uploadId, sessionId } = payload;

  console.log(`[Worker] Processing deletion for upload ${uploadId}`);

  await deleteUpstash(index, uploadId, sessionId);

  console.log(`[Worker] Deletion complete for upload ${uploadId}`);
}
