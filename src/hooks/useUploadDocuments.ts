"use client";

import { useQuery } from "@tanstack/react-query";
import type { UploadDocumentSummary } from "@/lib/document-utils";

interface UseUploadDocumentsOptions {
  initialData?: UploadDocumentSummary[];
  enabled?: boolean;
}

export function useUploadDocuments(
  uploadId: string | null | undefined,
  options?: UseUploadDocumentsOptions
) {
  const isValidUploadId = Boolean(uploadId && uploadId !== "undefined");

  return useQuery<UploadDocumentSummary[]>({
    queryKey: ["upload-documents", uploadId],
    queryFn: async () => {
      const response = await fetch(`/api/uploads/${uploadId}/documents`, {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("Failed to fetch documents");
      }

      const data = await response.json();
      return Array.isArray(data?.documents) ? data.documents : [];
    },
    initialData: options?.initialData,
    initialDataUpdatedAt: 0,
    enabled: isValidUploadId && options?.enabled !== false,
    refetchInterval: (query) => {
      const docs = query.state.data ?? [];
      const hasInFlight = docs.some(
        (doc) =>
          doc.processingStatus === "PENDING" ||
          doc.processingStatus === "PROCESSING"
      );
      return hasInFlight ? 3000 : false;
    },
    staleTime: 10_000,
    gcTime: 5 * 60 * 1000,
  });
}
