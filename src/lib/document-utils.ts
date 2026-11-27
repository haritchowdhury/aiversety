export type DocumentSourceType = "PDF" | "URL";

export type DocumentProcessingStatus =
  | "PENDING"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED";

export interface UploadDocumentSummary {
  id: string;
  uploadId: string;
  name: string;
  sourceType: DocumentSourceType;
  sourceUrl: string | null;
  pageCount: number | null;
  charCount: number | null;
  processingStatus: DocumentProcessingStatus;
  errorMessage: string | null;
  createdAt: string;
}

const ALLOWED_URL_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

/**
 * Validate and normalize a hyperlink URL for safe Markdown storage and PDF URI annotations.
 * Only permits http:, https:, and mailto: URLs.
 */
export function sanitizeHref(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (!ALLOWED_URL_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Derive a clean, display-friendly document name from a URL (and optional scraped page title).
 */
export function deriveUrlDocumentName(
  rawUrl: string,
  scrapedTitle?: string | null
): string {
  const cleanedTitle = scrapedTitle?.replace(/\s+/g, " ").trim();
  if (cleanedTitle && cleanedTitle.length > 0) {
    return cleanedTitle.slice(0, 120);
  }

  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./i, "");
    const segments = parsed.pathname
      .split("/")
      .filter(Boolean)
      .map((s) => decodeURIComponent(s));

    if (segments.length > 0) {
      const last = segments[segments.length - 1]
        .replace(/\.[^/.]+$/, "")
        .replace(/[-_]+/g, " ")
        .trim();
      if (last) {
        return `${host} - ${last}`.slice(0, 120);
      }
    }
    return host.slice(0, 120);
  } catch {
    return rawUrl.trim().slice(0, 120) || "Web Document";
  }
}

/**
 * Strip illegal filesystem characters from a filename segment.
 */
export function sanitizeFilenameSegment(
  value: string | null | undefined,
  maxLength = 80
): string {
  if (!value) return "";
  return value
    .replace(/\.pdf$/i, "")
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "")
    .slice(0, maxLength)
    .trim();
}

/**
 * Build the download PDF filename using the `classroom_filename.pdf` convention.
 * Returns both an RFC 5987 UTF-8 filename and a safe ASCII fallback for Content-Disposition.
 */
export function buildPdfDownloadFilenames(
  classroomName: string | null | undefined,
  documentName: string | null | undefined
): { utf8Filename: string; asciiFilename: string; contentDisposition: string } {
  const safeClassroom = sanitizeFilenameSegment(classroomName, 80);
  const safeDoc = sanitizeFilenameSegment(documentName, 90);

  let base: string;
  if (safeClassroom && safeDoc) {
    base = `${safeClassroom}_${safeDoc}`;
  } else {
    base = safeDoc || safeClassroom || "document";
  }

  const utf8Filename = `${base}.pdf`;

  const asciiBase = base
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/["\\;]/g, "")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");

  const asciiFilename = `${asciiBase || "document"}.pdf`;
  const encodedUtf8 = encodeURIComponent(utf8Filename).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );

  const contentDisposition = `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodedUtf8}`;

  return { utf8Filename, asciiFilename, contentDisposition };
}
