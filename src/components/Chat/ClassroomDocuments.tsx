"use client";

import React, { useState } from "react";
import {
  FileText,
  Globe,
  Download,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  FolderOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { InlineSpinner } from "@/components/loading/LoadingPrimitives";
import { useToast } from "@/hooks/use-toast";
import { useUploadDocuments } from "@/hooks/useUploadDocuments";
import {
  buildPdfDownloadFilenames,
  type UploadDocumentSummary,
} from "@/lib/document-utils";

interface ClassroomDocumentsProps {
  uploadId: string;
  classroomName?: string;
  initialDocuments?: UploadDocumentSummary[];
}

function extractFilenameFromHeader(headerValue: string | null): string | null {
  if (!headerValue) return null;

  const utf8Match = headerValue.match(/filename\*\s*=\s*UTF-8''([^;\n]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      // fall through to ascii match
    }
  }

  const asciiMatch = headerValue.match(/filename\s*=\s*"([^"]+)"/i);
  if (asciiMatch?.[1]) {
    return asciiMatch[1].trim();
  }

  return null;
}

export default function ClassroomDocuments({
  uploadId,
  classroomName,
  initialDocuments,
}: ClassroomDocumentsProps) {
  const { toast } = useToast();
  const [isExpanded, setIsExpanded] = useState(true);
  const [downloadingIds, setDownloadingIds] = useState<Record<string, boolean>>(
    {}
  );

  const isValidUpload = Boolean(uploadId && uploadId !== "undefined");

  const {
    data: documents = [],
    isLoading,
    isError,
  } = useUploadDocuments(uploadId, {
    initialData: initialDocuments,
    enabled: isValidUpload,
  });

  if (!isValidUpload) {
    return null;
  }

  const handleDownload = async (doc: UploadDocumentSummary) => {
    if (downloadingIds[doc.id]) return;

    setDownloadingIds((prev) => ({ ...prev, [doc.id]: true }));
    try {
      const response = await fetch(
        `/api/uploads/${uploadId}/documents/${doc.id}/download`
      );

      if (!response.ok) {
        let errorMessage = "Failed to generate PDF download";
        try {
          const errData = await response.json();
          if (errData?.error) errorMessage = errData.error;
        } catch {
          // ignore non-JSON error body
        }
        throw new Error(errorMessage);
      }

      const blob = await response.blob();
      const headerFilename = extractFilenameFromHeader(
        response.headers.get("Content-Disposition")
      );
      const fallbackFilename = buildPdfDownloadFilenames(
        classroomName,
        doc.name
      ).utf8Filename;
      const downloadName = headerFilename || fallbackFilename;

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = downloadName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (error) {
      console.error("Error downloading document PDF:", error);
      toast({
        variant: "destructive",
        description:
          error instanceof Error
            ? error.message
            : "Failed to download document PDF",
      });
    } finally {
      setDownloadingIds((prev) => {
        const next = { ...prev };
        delete next[doc.id];
        return next;
      });
    }
  };

  return (
    <div className="border-b border-gray-200 bg-white/60 flex-shrink-0">
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-white/80 transition-colors"
        aria-expanded={isExpanded}
      >
        <div className="flex items-center gap-2 min-w-0">
          <FolderOpen size={15} className="text-blue-600 flex-shrink-0" />
          <span className="text-sm font-semibold text-gray-800 truncate">
            Documents
          </span>
          <span className="text-xs font-medium text-blue-700 bg-blue-100/80 rounded-full px-2 py-0.5 leading-none">
            {documents.length}
          </span>
        </div>
        {isExpanded ? (
          <ChevronDown size={15} className="text-gray-500 flex-shrink-0" />
        ) : (
          <ChevronRight size={15} className="text-gray-500 flex-shrink-0" />
        )}
      </button>

      {isExpanded && (
        <div className="px-3 pb-3 max-h-48 overflow-y-auto custom-scrollbar">
          {isLoading && documents.length === 0 ? (
            <div className="flex items-center gap-2 px-2 py-2 text-xs text-gray-500">
              <InlineSpinner className="h-3.5 w-3.5 text-blue-500" />
              <span>Loading documents...</span>
            </div>
          ) : isError ? (
            <p className="px-2 py-1.5 text-xs text-red-600">
              Could not load documents.
            </p>
          ) : documents.length === 0 ? (
            <p className="px-2 py-1.5 text-xs text-gray-500">
              No downloadable documents saved yet.
            </p>
          ) : (
            <TooltipProvider delayDuration={250}>
              <ul className="space-y-1">
                {documents.map((doc) => {
                  const isDownloading = Boolean(downloadingIds[doc.id]);
                  const isPending =
                    doc.processingStatus === "PENDING" ||
                    doc.processingStatus === "PROCESSING";
                  const isFailed = doc.processingStatus === "FAILED";

                  return (
                    <li
                      key={doc.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-gray-200/80 bg-white/90 px-2.5 py-1.5 hover:border-blue-200 hover:bg-blue-50/40 transition-colors"
                    >
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {doc.sourceType === "URL" ? (
                              <Globe
                                size={14}
                                className="text-green-600 flex-shrink-0"
                              />
                            ) : (
                              <FileText
                                size={14}
                                className="text-blue-600 flex-shrink-0"
                              />
                            )}
                            <span className="text-xs font-medium text-gray-800 truncate">
                              {doc.name}
                            </span>
                          </div>
                        </TooltipTrigger>
                        <TooltipContent
                          side="right"
                          className="max-w-xs break-words"
                        >
                          <p className="font-medium text-xs">{doc.name}</p>
                          {doc.sourceType === "URL" && doc.sourceUrl && (
                            <p className="text-[11px] text-gray-400 break-all mt-0.5">
                              {doc.sourceUrl}
                            </p>
                          )}
                          {doc.sourceType === "PDF" && doc.pageCount ? (
                            <p className="text-[11px] text-gray-400 mt-0.5">
                              {doc.pageCount}{" "}
                              {doc.pageCount === 1 ? "page" : "pages"}
                            </p>
                          ) : null}
                        </TooltipContent>
                      </Tooltip>

                      <div className="flex-shrink-0 flex items-center">
                        {isPending ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span
                                className="inline-flex items-center gap-1 text-[11px] text-blue-600 px-1"
                                aria-label="Processing document"
                              >
                                <InlineSpinner className="h-3.5 w-3.5 text-blue-600" />
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="right">
                              <span>Processing document...</span>
                            </TooltipContent>
                          </Tooltip>
                        ) : isFailed ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span
                                className="inline-flex items-center text-red-500 px-1"
                                aria-label="Processing failed"
                              >
                                <AlertCircle size={14} />
                              </span>
                            </TooltipTrigger>
                            <TooltipContent
                              side="right"
                              className="max-w-xs break-words"
                            >
                              <span>
                                {doc.errorMessage || "Failed to process document"}
                              </span>
                            </TooltipContent>
                          </Tooltip>
                        ) : (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => handleDownload(doc)}
                                disabled={isDownloading}
                                className="h-6 w-6 p-0 text-gray-600 hover:text-blue-700 hover:bg-blue-100/70"
                                aria-label={`Download ${doc.name} as PDF`}
                              >
                                {isDownloading ? (
                                  <InlineSpinner className="h-3.5 w-3.5 text-blue-600" />
                                ) : (
                                  <Download size={13} />
                                )}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="right">
                              <span>Download PDF</span>
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </TooltipProvider>
          )}
        </div>
      )}
    </div>
  );
}
