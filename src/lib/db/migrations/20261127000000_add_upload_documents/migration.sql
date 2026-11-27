-- CreateEnum
CREATE TYPE "DocumentSourceType" AS ENUM ('PDF', 'URL');

-- CreateTable
CREATE TABLE "UploadDocument" (
    "id" TEXT NOT NULL,
    "uploadId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sourceType" "DocumentSourceType" NOT NULL,
    "sourceUrl" TEXT,
    "content" TEXT NOT NULL,
    "contentFormat" TEXT NOT NULL DEFAULT 'markdown',
    "pageCount" INTEGER,
    "charCount" INTEGER,
    "processingStatus" "ProcessingStatus" NOT NULL DEFAULT 'PENDING',
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UploadDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UploadDocument_uploadId_createdAt_idx" ON "UploadDocument"("uploadId", "createdAt");

-- CreateIndex
CREATE INDEX "UploadDocument_uploadId_processingStatus_idx" ON "UploadDocument"("uploadId", "processingStatus");

-- AddForeignKey
ALTER TABLE "UploadDocument" ADD CONSTRAINT "UploadDocument_uploadId_fkey" FOREIGN KEY ("uploadId") REFERENCES "Upload"("id") ON DELETE CASCADE ON UPDATE CASCADE;
