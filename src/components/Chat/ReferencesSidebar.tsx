"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Info,
  X,
} from "lucide-react";
import clsx from "clsx";
import { Button } from "@/components/ui/button";
import {
  alignHighlightsWithLinks,
  buildContentPieces,
  extractHttpUrl,
  extractLinkSpans,
  formatCompactUrl,
  slicePiecesForRange,
  type ContentPiece,
  type NormalizedRange,
  type RenderInlineSegment,
} from "@/lib/referenceLinks";
import type { ChatMessage, HighlightRange, ReferenceChunk } from "@/types/chat";

export type ReferencesSidebarProps = {
  message: ChatMessage | null;
  questionPreview?: string | null;
  isLatest?: boolean;
  onClose: () => void;
};

type FilterTab = "all" | "cited";

type DisplayChunk = {
  chunk: ReferenceChunk;
  originalIndex: number;
  contentPieces: ContentPiece[];
  normalizedHighlights: NormalizedRange[];
  highlightStartOffset: number;
};

function formatChunkLabel(
  chunkId: string | undefined,
  fallbackIndex: number
): string {
  if (chunkId) {
    const match = chunkId.match(/^(?:chunk[-_\s]?|c)(\d+)$/i);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (parsed > 0) return `Chunk #${parsed}`;
    }
    if (/^\d+$/.test(chunkId)) {
      const parsed = parseInt(chunkId, 10);
      if (parsed > 0) return `Chunk #${parsed}`;
    }
  }
  return `Chunk #${fallbackIndex + 1}`;
}

function formatScorePercent(score: number): number {
  if (score <= 1) {
    return Math.round(Math.max(0, score) * 100);
  }
  return Math.round(Math.min(100, score));
}

function normalizeHighlights(
  contentLength: number,
  highlights?: HighlightRange[]
): NormalizedRange[] {
  if (!highlights || highlights.length === 0 || contentLength <= 0) {
    return [];
  }

  const clamped = highlights
    .filter(
      (h): h is HighlightRange =>
        Boolean(h) &&
        typeof h.start === "number" &&
        typeof h.end === "number" &&
        Number.isFinite(h.start) &&
        Number.isFinite(h.end)
    )
    .map((h) => ({
      start: Math.max(0, Math.min(contentLength, Math.floor(h.start))),
      end: Math.max(0, Math.min(contentLength, Math.floor(h.end))),
    }))
    .filter((h) => h.end > h.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  if (clamped.length === 0) return [];

  const merged: NormalizedRange[] = [{ ...clamped[0] }];
  for (let i = 1; i < clamped.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = clamped[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }

  return merged;
}

const ReferencesSidebar = ({
  message,
  questionPreview,
  isLatest = false,
  onClose,
}: ReferencesSidebarProps) => {
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [activeHighlightIdx, setActiveHighlightIdx] = useState(0);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const markRefs = useRef<Map<number, HTMLElement>>(new Map());

  // Reset tab, highlight index, and scroll position when switching messages
  useEffect(() => {
    setFilterTab("all");
    setActiveHighlightIdx(0);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [message]);

  const references = useMemo<ReferenceChunk[]>(
    () => (Array.isArray(message?.references) ? message.references : []),
    [message]
  );

  const legacySources = useMemo<string[]>(
    () => (Array.isArray(message?.sources) ? message.sources : []),
    [message]
  );

  // Order cited chunks first (preserving relative order), then uncited chunks
  const { orderedCited, orderedUncited } = useMemo(() => {
    const cited: Array<{ chunk: ReferenceChunk; originalIndex: number }> = [];
    const uncited: Array<{ chunk: ReferenceChunk; originalIndex: number }> = [];

    references.forEach((chunk, originalIndex) => {
      if (chunk.isCited) {
        cited.push({ chunk, originalIndex });
      } else {
        uncited.push({ chunk, originalIndex });
      }
    });

    return { orderedCited: cited, orderedUncited: uncited };
  }, [references]);

  const citedCount = orderedCited.length;
  const uncitedCount = orderedUncited.length;

  // Build visible display chunks with global highlight offsets
  const { visibleCited, visibleUncited, totalHighlights } = useMemo(() => {
    let runningOffset = 0;

    const toDisplayChunk = (item: {
      chunk: ReferenceChunk;
      originalIndex: number;
    }): DisplayChunk => {
      const content = item.chunk.content ?? "";
      const linkSpans = extractLinkSpans(content);
      const contentPieces = buildContentPieces(content, linkSpans);
      const rawNormalized = normalizeHighlights(
        content.length,
        item.chunk.highlights
      );
      const normalized = alignHighlightsWithLinks(rawNormalized, linkSpans);
      const offset = runningOffset;
      runningOffset += normalized.length;
      return {
        chunk: item.chunk,
        originalIndex: item.originalIndex,
        contentPieces,
        normalizedHighlights: normalized,
        highlightStartOffset: offset,
      };
    };

    const citedDisplay = orderedCited.map(toDisplayChunk);
    const uncitedDisplay =
      filterTab === "all" ? orderedUncited.map(toDisplayChunk) : [];

    return {
      visibleCited: citedDisplay,
      visibleUncited: uncitedDisplay,
      totalHighlights: runningOffset,
    };
  }, [orderedCited, orderedUncited, filterTab]);

  const safeActiveHighlightIdx =
    totalHighlights > 0
      ? Math.min(activeHighlightIdx, totalHighlights - 1)
      : 0;

  const handleTabChange = (nextTab: FilterTab) => {
    setFilterTab(nextTab);
    setActiveHighlightIdx(0);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const jumpToHighlight = useCallback(
    (nextIndex: number) => {
      if (totalHighlights <= 0) return;
      const wrapped =
        ((nextIndex % totalHighlights) + totalHighlights) % totalHighlights;
      setActiveHighlightIdx(wrapped);
      const target = markRefs.current.get(wrapped);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    },
    [totalHighlights]
  );

  const registerMarkRef = useCallback(
    (globalIdx: number) => (el: HTMLElement | null) => {
      if (el) {
        markRefs.current.set(globalIdx, el);
      } else {
        markRefs.current.delete(globalIdx);
      }
    },
    []
  );

  const renderInlineSegments = (
    segments: RenderInlineSegment[],
    insideMark: boolean
  ) =>
    segments.map((segment) => {
      if (segment.type === "text") {
        return <React.Fragment key={segment.key}>{segment.text}</React.Fragment>;
      }
      return (
        <a
          key={segment.key}
          href={segment.href}
          target="_blank"
          rel="noopener noreferrer"
          title={segment.href}
          onClick={(e) => e.stopPropagation()}
          className={clsx(
            "underline underline-offset-2 transition-colors break-words",
            insideMark
              ? "text-blue-900 hover:text-blue-950 decoration-blue-700/60 hover:decoration-blue-900"
              : "text-blue-600 hover:text-blue-800 decoration-blue-300 hover:decoration-blue-600"
          )}
        >
          {segment.text}
        </a>
      );
    });

  const renderHighlightedContent = (
    content: string,
    pieces: ContentPiece[],
    ranges: NormalizedRange[],
    startOffset: number
  ) => {
    if (ranges.length === 0) {
      return renderInlineSegments(
        slicePiecesForRange(content, pieces, 0, content.length, "plain"),
        false
      );
    }

    const nodes: React.ReactNode[] = [];
    let cursor = 0;

    ranges.forEach((range, localIdx) => {
      if (range.start > cursor) {
        const beforeSegments = slicePiecesForRange(
          content,
          pieces,
          cursor,
          range.start,
          `pre-${localIdx}`
        );
        if (beforeSegments.length > 0) {
          nodes.push(
            <React.Fragment key={`text-${cursor}`}>
              {renderInlineSegments(beforeSegments, false)}
            </React.Fragment>
          );
        }
      }

      const globalIdx = startOffset + localIdx;
      const isFocused = globalIdx === safeActiveHighlightIdx;
      const markSegments = slicePiecesForRange(
        content,
        pieces,
        range.start,
        range.end,
        `mark-${globalIdx}`
      );

      if (markSegments.length > 0) {
        nodes.push(
          <mark
            key={`mark-${globalIdx}-${range.start}`}
            ref={registerMarkRef(globalIdx)}
            onClick={() => setActiveHighlightIdx(globalIdx)}
            className={clsx(
              "text-gray-900 rounded-sm px-0.5 cursor-pointer transition-colors",
              isFocused
                ? "bg-yellow-300 ring-2 ring-amber-500"
                : "bg-yellow-200 hover:bg-yellow-300/80"
            )}
          >
            {renderInlineSegments(markSegments, true)}
          </mark>
        );
      }

      cursor = range.end;
    });

    if (cursor < content.length) {
      const tailSegments = slicePiecesForRange(
        content,
        pieces,
        cursor,
        content.length,
        "tail"
      );
      if (tailSegments.length > 0) {
        nodes.push(
          <React.Fragment key={`text-tail-${cursor}`}>
            {renderInlineSegments(tailSegments, false)}
          </React.Fragment>
        );
      }
    }

    return nodes;
  };

  const renderChunkCard = ({
    chunk,
    originalIndex,
    contentPieces,
    normalizedHighlights,
    highlightStartOffset,
  }: DisplayChunk) => {
    const chunkLabel = formatChunkLabel(chunk.chunkId, originalIndex);
    const externalUrl =
      extractHttpUrl(chunk.fileName) ?? extractHttpUrl(chunk.source);
    const sourceLabel = externalUrl
      ? formatCompactUrl(externalUrl, 64)
      : chunk.source || chunk.fileName || "Document chunk";
    const hasScore =
      typeof chunk.score === "number" && Number.isFinite(chunk.score);
    const showSupportingCallout =
      chunk.isCited && normalizedHighlights.length === 0;

    return (
      <article
        key={`${chunk.chunkId || "chunk"}-${originalIndex}`}
        className={clsx(
          "bg-white rounded-lg border shadow-sm p-3.5 transition-colors",
          chunk.isCited
            ? "border-amber-200 border-l-4 border-l-yellow-400"
            : "border-gray-200"
        )}
      >
        {/* Card Header */}
        <div className="flex flex-col gap-1.5 pb-2.5 mb-2.5 border-b border-gray-100">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="inline-flex items-center rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-semibold text-gray-700 border border-gray-200">
                {chunkLabel}
              </span>

              {chunk.isCited && (
                <span className="inline-flex items-center rounded-full bg-yellow-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900 border border-yellow-300">
                  Cited
                </span>
              )}

              {typeof chunk.pageNumber === "number" && chunk.pageNumber > 0 && (
                <span className="inline-flex items-center rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700 border border-blue-200">
                  p. {chunk.pageNumber}
                </span>
              )}
            </div>

            {hasScore && (
              <span className="inline-flex items-center rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 border border-emerald-200 flex-shrink-0">
                {formatScorePercent(chunk.score as number)}% match
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 min-w-0 text-xs text-gray-600">
            <FileText className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />
            {externalUrl ? (
              <a
                href={externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={externalUrl}
                className="inline-flex items-center gap-1 min-w-0 font-medium text-blue-600 hover:text-blue-800 hover:underline transition-colors"
              >
                <span className="truncate">{sourceLabel}</span>
                <ExternalLink className="h-3 w-3 flex-shrink-0" />
              </a>
            ) : (
              <span
                className="font-medium text-gray-700 truncate"
                title={sourceLabel}
              >
                {sourceLabel}
              </span>
            )}
          </div>
        </div>

        {/* Supporting context callout when cited without span highlights */}
        {showSupportingCallout && (
          <div className="bg-yellow-50 border border-yellow-200 text-amber-900 text-xs px-2.5 py-1.5 rounded mb-2">
            Used as supporting context for this answer
          </div>
        )}

        {/* Chunk Body */}
        <div className="whitespace-pre-wrap break-words text-xs sm:text-sm leading-relaxed text-gray-800">
          {renderHighlightedContent(
            chunk.content ?? "",
            contentPieces,
            normalizedHighlights,
            highlightStartOffset
          )}
        </div>
      </article>
    );
  };

  const showSectionDividers =
    filterTab === "all" && citedCount > 0 && uncitedCount > 0;

  return (
    <aside
      aria-label="References sidebar"
      className="flex flex-col h-full w-full min-w-0 bg-gray-50"
    >
      {/* Header */}
      <div className="flex-shrink-0 bg-gradient-to-br from-blue-50 to-green-50 border-b border-gray-200 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="h-4 w-4 text-blue-700 flex-shrink-0" />
            <h2 className="text-base font-semibold text-gray-800 truncate">
              References
            </h2>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label="Close references sidebar"
            className="h-7 w-7 p-0 text-gray-500 hover:text-gray-900 hover:bg-white/70 flex-shrink-0"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Subtitle: question preview + latest/previous badge */}
        {message && (
          <div className="mt-1.5 flex items-center gap-2 min-w-0">
            <span
              className={clsx(
                "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium border flex-shrink-0",
                isLatest
                  ? "bg-blue-100 text-blue-800 border-blue-200"
                  : "bg-amber-100 text-amber-900 border-amber-200"
              )}
            >
              {isLatest ? "Latest" : "Previous message"}
            </span>
            {questionPreview ? (
              <p
                className="text-xs text-gray-600 truncate min-w-0"
                title={questionPreview}
              >
                {questionPreview}
              </p>
            ) : (
              <p className="text-xs text-gray-500 truncate min-w-0">
                Selected assistant response
              </p>
            )}
          </div>
        )}

        {/* Controls Bar: Filter Tabs + Highlight Navigation */}
        {references.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Filter reference chunks"
              className="inline-flex items-center rounded-md bg-white/80 p-0.5 border border-gray-200 shadow-sm"
            >
              <button
                type="button"
                role="tab"
                aria-selected={filterTab === "all"}
                onClick={() => handleTabChange("all")}
                className={clsx(
                  "px-2.5 py-1 text-xs font-medium rounded transition-colors",
                  filterTab === "all"
                    ? "bg-blue-600 text-white shadow-sm"
                    : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
                )}
              >
                All Chunks ({references.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filterTab === "cited"}
                onClick={() => handleTabChange("cited")}
                className={clsx(
                  "px-2.5 py-1 text-xs font-medium rounded transition-colors",
                  filterTab === "cited"
                    ? "bg-amber-500 text-white shadow-sm"
                    : "text-gray-600 hover:text-gray-900 hover:bg-gray-100"
                )}
              >
                Cited Only ({citedCount})
              </button>
            </div>

            {totalHighlights > 0 && (
              <div className="inline-flex items-center gap-1 rounded-md bg-white/90 px-2 py-0.5 border border-yellow-300 shadow-sm">
                <span className="text-xs font-medium text-amber-900 tabular-nums px-1">
                  {safeActiveHighlightIdx + 1} / {totalHighlights}{" "}
                  <span className="hidden sm:inline text-amber-800/80 font-normal">
                    {totalHighlights === 1 ? "highlight" : "highlights"}
                  </span>
                </span>
                <div className="flex items-center border-l border-yellow-200 pl-1">
                  <button
                    type="button"
                    onClick={() => jumpToHighlight(safeActiveHighlightIdx - 1)}
                    aria-label="Previous highlight"
                    title="Previous highlight"
                    className="p-0.5 rounded text-gray-600 hover:text-gray-900 hover:bg-yellow-100 transition-colors"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => jumpToHighlight(safeActiveHighlightIdx + 1)}
                    aria-label="Next highlight"
                    title="Next highlight"
                    className="p-0.5 rounded text-gray-600 hover:text-gray-900 hover:bg-yellow-100 transition-colors"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Body */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-3"
      >
        {/* Case 1: Rich Reference Chunks */}
        {message && references.length > 0 && (
          <>
            {filterTab === "cited" && visibleCited.length === 0 ? (
              <div className="bg-white rounded-lg border border-gray-200 p-6 text-center space-y-2.5">
                <p className="text-sm font-medium text-gray-700">
                  No chunks were explicitly cited for this answer.
                </p>
                <p className="text-xs text-gray-500">
                  You can inspect all {references.length} retrieved context
                  chunks instead.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleTabChange("all")}
                  className="text-xs"
                >
                  Show All Chunks ({references.length})
                </Button>
              </div>
            ) : (
              <>
                {showSectionDividers && (
                  <div className="flex items-center gap-2 pt-0.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
                      Cited in Answer ({citedCount})
                    </span>
                    <div className="h-px flex-1 bg-amber-200" />
                  </div>
                )}

                {visibleCited.map(renderChunkCard)}

                {showSectionDividers && (
                  <div className="flex items-center gap-2 pt-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                      Other Retrieved Context ({uncitedCount})
                    </span>
                    <div className="h-px flex-1 bg-gray-200" />
                  </div>
                )}

                {visibleUncited.map(renderChunkCard)}
              </>
            )}
          </>
        )}

        {/* Case 2: Legacy Message with Sources Only */}
        {message && references.length === 0 && legacySources.length > 0 && (
          <div className="space-y-3">
            <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded-lg p-3 flex items-start gap-2.5 text-xs leading-relaxed">
              <Info className="h-4 w-4 text-blue-600 flex-shrink-0 mt-0.5" />
              <span>
                Detailed text chunks and yellow highlights are available for
                newly generated messages.
              </span>
            </div>

            <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-3.5 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                Sources ({legacySources.length})
              </h3>
              <ul className="divide-y divide-gray-100">
                {legacySources.map((source, idx) => {
                  const sourceUrl = extractHttpUrl(source);
                  return (
                    <li
                      key={`${source}-${idx}`}
                      className="py-2 first:pt-1 last:pb-0 flex items-center justify-between gap-2 text-xs sm:text-sm text-gray-700"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />
                        {sourceUrl ? (
                          <a
                            href={sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={sourceUrl}
                            className="inline-flex items-center gap-1 min-w-0 text-blue-600 hover:text-blue-800 hover:underline break-all transition-colors"
                          >
                            <span className="truncate">
                              {formatCompactUrl(sourceUrl, 64)}
                            </span>
                            <ExternalLink className="h-3.5 w-3.5 flex-shrink-0" />
                          </a>
                        ) : (
                          <span className="break-all">{source}</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}

        {/* Case 3: Empty State */}
        {(!message ||
          (references.length === 0 && legacySources.length === 0)) && (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
            <div className="h-11 w-11 rounded-full bg-gray-100 border border-gray-200 flex items-center justify-center mb-3">
              <BookOpen className="h-5 w-5 text-gray-400" />
            </div>
            <p className="text-sm font-medium text-gray-700">
              No references available for this message.
            </p>
            <p className="text-xs text-gray-500 mt-1 max-w-xs">
              Select an AI response in the chat to view its retrieved document
              chunks and highlighted citations.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
};

export default ReferencesSidebar;
