import type { HighlightRange } from "@/types/chat";

const MIN_QUOTE_LENGTH = 3;
const MIN_ANCHOR_WORDS = 6;
const PRIMARY_ANCHOR_WORD_COUNT = 4;
const SECONDARY_ANCHOR_WORD_COUNT = 3;
const MIN_SECONDARY_ANCHOR_CHARS = 8;
const MAX_ANCHOR_SPAN_MULTIPLIER = 1.5;
const MIN_SECONDARY_SPAN_MULTIPLIER = 0.5;
const MAX_OCCURRENCES_PER_NEEDLE = 200;

const ALPHANUMERIC_REGEX = /[\p{L}\p{N}]/u;
const WHITESPACE_REGEX = /\s/;
const ELLIPSIS_DETECT_REGEX = /(?:\[\s*(?:\.{3,}|…)\s*\]|\.{3,}|…)/;
const ELLIPSIS_SPLIT_REGEX = /\s*(?:\[\s*(?:\.{3,}|…)\s*\]|\.{3,}|…)\s*/g;
const LEADING_NON_ALNUM_REGEX = /^[^\p{L}\p{N}]+/u;
const TRAILING_NON_ALNUM_REGEX = /[^\p{L}\p{N}]+$/u;

const QUOTE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['"', '"'],
  ["'", "'"],
  ["\u201C", "\u201D"],
  ["\u2018", "\u2019"],
];

type NormalizedText = {
  text: string;
  origStart: number[];
  origEnd: number[];
};

function isMeaningfulQuote(trimmed: string): boolean {
  return trimmed.length >= MIN_QUOTE_LENGTH && ALPHANUMERIC_REGEX.test(trimmed);
}

function isSubstantialSegment(normText: string): boolean {
  if (normText.length >= 8) return true;
  const wordCount = normText.split(" ").filter(Boolean).length;
  return wordCount >= 2 && normText.length >= 4;
}

function normalizeChar(raw: string): string {
  switch (raw) {
    case "\u2018":
    case "\u2019":
    case "\u201A":
    case "\u201B":
    case "\u2032":
      return "'";
    case "\u201C":
    case "\u201D":
    case "\u201E":
    case "\u201F":
    case "\u2033":
      return '"';
    case "\u2010":
    case "\u2011":
    case "\u2012":
    case "\u2013":
    case "\u2014":
    case "\u2015":
    case "\u2212":
      return "-";
    default:
      return raw.toLowerCase();
  }
}

/**
 * Normalizes text for resilient PDF matching while maintaining an exact
 * character-level mapping from each normalized index back to the half-open
 * `[origStart[k], origEnd[k])` span in `input`.
 */
function normalizeText(input: string): NormalizedText {
  const out: string[] = [];
  const origStart: number[] = [];
  const origEnd: number[] = [];

  let inWhitespace = false;

  for (let i = 0; i < input.length; ) {
    const codePoint = input.codePointAt(i);
    if (codePoint === undefined) break;

    const charLen = codePoint > 0xffff ? 2 : 1;
    const raw = input.slice(i, i + charLen);
    const nextIndex = i + charLen;

    // Strip soft hyphens and zero-width spaces without disrupting whitespace collapsing.
    if (raw === "\u00AD" || raw === "\u200B") {
      i = nextIndex;
      continue;
    }

    if (WHITESPACE_REGEX.test(raw)) {
      if (out.length > 0) {
        if (!inWhitespace) {
          out.push(" ");
          origStart.push(i);
          origEnd.push(nextIndex);
          inWhitespace = true;
        } else {
          origEnd[origEnd.length - 1] = nextIndex;
        }
      }
      i = nextIndex;
      continue;
    }

    inWhitespace = false;
    const normalized = normalizeChar(raw);
    for (let j = 0; j < normalized.length; j++) {
      out.push(normalized[j]);
      origStart.push(i);
      origEnd.push(nextIndex);
    }

    i = nextIndex;
  }

  // Trim trailing collapsed space so normalized text has no leading/trailing spaces.
  if (out.length > 0 && out[out.length - 1] === " ") {
    out.pop();
    origStart.pop();
    origEnd.pop();
  }

  return {
    text: out.join(""),
    origStart,
    origEnd,
  };
}

function mapNormalizedRange(
  norm: NormalizedText,
  normStart: number,
  normEnd: number,
  contentLength: number
): { start: number; end: number } | null {
  if (normStart < 0 || normEnd <= normStart || normEnd > norm.text.length) {
    return null;
  }
  const rawStart = norm.origStart[normStart];
  const rawEnd = norm.origEnd[normEnd - 1];
  const start = Math.max(0, Math.min(contentLength, rawStart));
  const end = Math.max(0, Math.min(contentLength, rawEnd));
  if (start >= end) {
    return null;
  }
  return { start, end };
}

function findAllOccurrences(haystack: string, needle: string): number[] {
  if (!needle || needle.length > haystack.length) {
    return [];
  }
  const indices: number[] = [];
  let searchFrom = 0;
  while (indices.length < MAX_OCCURRENCES_PER_NEEDLE) {
    const idx = haystack.indexOf(needle, searchFrom);
    if (idx === -1) break;
    indices.push(idx);
    searchFrom = idx + 1;
  }
  return indices;
}

function findBestBoundedAnchorPair(
  normContentText: string,
  firstAnchor: string,
  lastAnchor: string,
  maxSpan: number,
  minSpan: number,
  targetLen: number,
  requireDisjoint: boolean
): { normStart: number; normEnd: number } | null {
  if (!firstAnchor || !lastAnchor) return null;

  const startPositions = findAllOccurrences(normContentText, firstAnchor);
  if (startPositions.length === 0) return null;

  const endAnchorPositions = findAllOccurrences(normContentText, lastAnchor);
  if (endAnchorPositions.length === 0) return null;

  let bestStart = -1;
  let bestEnd = -1;
  let bestDiff = Number.POSITIVE_INFINITY;
  let bestSpan = Number.POSITIVE_INFINITY;

  for (const s of startPositions) {
    for (const eStart of endAnchorPositions) {
      const e = eStart + lastAnchor.length;
      if (requireDisjoint) {
        if (eStart < s + firstAnchor.length) continue;
      } else {
        if (eStart <= s || e <= s + firstAnchor.length) continue;
      }

      const span = e - s;
      if (span <= 0 || span < minSpan || span > maxSpan) continue;

      const diff = Math.abs(span - targetLen);
      if (
        diff < bestDiff ||
        (diff === bestDiff && span < bestSpan) ||
        (diff === bestDiff && span === bestSpan && s < bestStart)
      ) {
        bestStart = s;
        bestEnd = e;
        bestDiff = diff;
        bestSpan = span;
      }
    }
  }

  if (bestStart === -1 || bestEnd === -1) {
    return null;
  }

  return { normStart: bestStart, normEnd: bestEnd };
}

function trimEdgePunctuation(
  firstAnchor: string,
  lastAnchor: string
): { first: string; last: string } | null {
  const trimmedFirst = firstAnchor.replace(LEADING_NON_ALNUM_REGEX, "");
  const trimmedLast = lastAnchor.replace(TRAILING_NON_ALNUM_REGEX, "");
  if (
    (trimmedFirst === firstAnchor && trimmedLast === lastAnchor) ||
    trimmedFirst.length < MIN_QUOTE_LENGTH ||
    trimmedLast.length < MIN_QUOTE_LENGTH
  ) {
    return null;
  }
  return { first: trimmedFirst, last: trimmedLast };
}

function matchBoundedAnchors(
  normContent: NormalizedText,
  normQuoteText: string,
  originalQuote: string,
  contentLength: number
): HighlightRange | null {
  const words = normQuoteText.split(" ").filter(Boolean);
  if (words.length < MIN_ANCHOR_WORDS) {
    return null;
  }

  const maxSpan = Math.ceil(normQuoteText.length * MAX_ANCHOR_SPAN_MULTIPLIER);

  // Primary: first 4 words and last 4 words.
  const first4 = words.slice(0, PRIMARY_ANCHOR_WORD_COUNT).join(" ");
  const last4 = words.slice(-PRIMARY_ANCHOR_WORD_COUNT).join(" ");
  const disjoint4 = words.length >= PRIMARY_ANCHOR_WORD_COUNT * 2;

  let match = findBestBoundedAnchorPair(
    normContent.text,
    first4,
    last4,
    maxSpan,
    1,
    normQuoteText.length,
    disjoint4
  );

  if (!match) {
    const trimmed4 = trimEdgePunctuation(first4, last4);
    if (trimmed4) {
      match = findBestBoundedAnchorPair(
        normContent.text,
        trimmed4.first,
        trimmed4.last,
        maxSpan,
        1,
        normQuoteText.length,
        disjoint4
      );
    }
  }

  // Secondary fallback for 6-7 word quotes (where a middle paraphrase falls inside both 4-word windows)
  // or paraphrases landing on word 4, using stricter length & span guards.
  if (!match) {
    const first3 = words.slice(0, SECONDARY_ANCHOR_WORD_COUNT).join(" ");
    const last3 = words.slice(-SECONDARY_ANCHOR_WORD_COUNT).join(" ");
    const minSpan = Math.floor(normQuoteText.length * MIN_SECONDARY_SPAN_MULTIPLIER);

    if (
      first3.length >= MIN_SECONDARY_ANCHOR_CHARS &&
      last3.length >= MIN_SECONDARY_ANCHOR_CHARS
    ) {
      match = findBestBoundedAnchorPair(
        normContent.text,
        first3,
        last3,
        maxSpan,
        minSpan,
        normQuoteText.length,
        true
      );
    }

    if (!match) {
      const trimmed3 = trimEdgePunctuation(first3, last3);
      if (
        trimmed3 &&
        trimmed3.first.length >= MIN_SECONDARY_ANCHOR_CHARS &&
        trimmed3.last.length >= MIN_SECONDARY_ANCHOR_CHARS
      ) {
        match = findBestBoundedAnchorPair(
          normContent.text,
          trimmed3.first,
          trimmed3.last,
          maxSpan,
          minSpan,
          normQuoteText.length,
          true
        );
      }
    }
  }

  if (!match) {
    return null;
  }

  const mapped = mapNormalizedRange(
    normContent,
    match.normStart,
    match.normEnd,
    contentLength
  );
  if (!mapped) {
    return null;
  }

  return {
    start: mapped.start,
    end: mapped.end,
    quote: originalQuote,
  };
}

function findSegmentCandidates(
  normContent: NormalizedText,
  rawSegment: string,
  contentLength: number
): { normText: string; candidates: HighlightRange[] } {
  const normSeg = normalizeText(rawSegment).text;
  if (!isMeaningfulQuote(normSeg)) {
    return { normText: normSeg, candidates: [] };
  }

  const candidates: HighlightRange[] = [];
  let occurrences = findAllOccurrences(normContent.text, normSeg);
  let matchedNeedleLen = normSeg.length;

  if (occurrences.length === 0) {
    const edgeTrimmed = normSeg
      .replace(LEADING_NON_ALNUM_REGEX, "")
      .replace(TRAILING_NON_ALNUM_REGEX, "");
    if (edgeTrimmed !== normSeg && isMeaningfulQuote(edgeTrimmed)) {
      occurrences = findAllOccurrences(normContent.text, edgeTrimmed);
      matchedNeedleLen = edgeTrimmed.length;
    }
  }

  for (const idx of occurrences) {
    const mapped = mapNormalizedRange(
      normContent,
      idx,
      idx + matchedNeedleLen,
      contentLength
    );
    if (mapped) {
      candidates.push({
        start: mapped.start,
        end: mapped.end,
        quote: rawSegment,
      });
    }
  }

  if (candidates.length === 0) {
    const anchorMatch = matchBoundedAnchors(
      normContent,
      normSeg,
      rawSegment,
      contentLength
    );
    if (anchorMatch) {
      candidates.push(anchorMatch);
    }
  }

  return { normText: normSeg, candidates };
}

function matchEllipsisQuote(
  content: string,
  quote: string,
  getLowerContent: () => string,
  getNormContent: () => NormalizedText
): HighlightRange[] {
  const rawSegments = quote
    .split(ELLIPSIS_SPLIT_REGEX)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);

  if (rawSegments.length === 0) {
    return [];
  }

  // Leading/trailing ellipsis around a single segment (e.g. "...exact phrase...").
  if (rawSegments.length === 1) {
    const single = rawSegments[0];
    if (!isMeaningfulQuote(single)) {
      return [];
    }
    return matchDirectQuote(content, single, getLowerContent, getNormContent, false);
  }

  const normContent = getNormContent();
  const matchedGroups: Array<{ normText: string; candidates: HighlightRange[] }> = [];

  for (const seg of rawSegments) {
    if (!isMeaningfulQuote(seg)) continue;
    const found = findSegmentCandidates(normContent, seg, content.length);
    if (found.candidates.length > 0) {
      matchedGroups.push(found);
    }
  }

  if (matchedGroups.length === 0) {
    return [];
  }

  // If only a single segment matched out of a multi-segment ellipsis quote,
  // require it to be substantial so short stop-words don't false-match.
  if (matchedGroups.length === 1) {
    const only = matchedGroups[0];
    if (!isSubstantialSegment(only.normText)) {
      return [];
    }
    return [only.candidates[0]];
  }

  // Pick the tightest ordered chain across matched segments.
  let bestChain: HighlightRange[] | null = null;
  let bestSpan = Number.POSITIVE_INFINITY;

  for (const firstCandidate of matchedGroups[0].candidates) {
    const chain: HighlightRange[] = [firstCandidate];
    let valid = true;

    for (let g = 1; g < matchedGroups.length; g++) {
      const prev = chain[chain.length - 1];
      const nextCandidates = matchedGroups[g].candidates;

      // Prefer non-overlapping in-order candidate; fall back to start >= prev.start.
      const nextNonOverlapping = nextCandidates.find((c) => c.start >= prev.end);
      const nextOrdered =
        nextNonOverlapping ?? nextCandidates.find((c) => c.start >= prev.start);

      if (!nextOrdered) {
        valid = false;
        break;
      }
      chain.push(nextOrdered);
    }

    if (valid) {
      const span = chain[chain.length - 1].end - chain[0].start;
      if (span < bestSpan) {
        bestSpan = span;
        bestChain = chain;
      }
    }
  }

  if (bestChain) {
    return bestChain;
  }

  // Fallback if segments appeared out of order: keep substantial matched segments.
  return matchedGroups
    .filter((group) => isSubstantialSegment(group.normText))
    .map((group) => group.candidates[0]);
}

function matchDirectQuote(
  content: string,
  quote: string,
  getLowerContent: () => string,
  getNormContent: () => NormalizedText,
  allowEllipsis: boolean
): HighlightRange[] {
  // Tier 1: Exact substring match.
  const exactIdx = content.indexOf(quote);
  if (exactIdx !== -1) {
    return [
      {
        start: exactIdx,
        end: exactIdx + quote.length,
        quote,
      },
    ];
  }

  // Tier 2: Case-insensitive exact match (only when lowercasing preserves UTF-16 length 1:1).
  const lowerContent = getLowerContent();
  const lowerQuote = quote.toLowerCase();
  if (
    lowerContent.length === content.length &&
    lowerQuote.length === quote.length
  ) {
    const ciIdx = lowerContent.indexOf(lowerQuote);
    if (ciIdx !== -1) {
      return [
        {
          start: ciIdx,
          end: ciIdx + quote.length,
          quote,
        },
      ];
    }
  }

  // Tier 3: Normalized whitespace & punctuation match with original character index map.
  const normContent = getNormContent();
  const normQuote = normalizeText(quote).text;
  if (!isMeaningfulQuote(normQuote)) {
    return [];
  }

  const normIdx = normContent.text.indexOf(normQuote);
  if (normIdx !== -1) {
    const mapped = mapNormalizedRange(
      normContent,
      normIdx,
      normIdx + normQuote.length,
      content.length
    );
    if (mapped) {
      return [
        {
          start: mapped.start,
          end: mapped.end,
          quote,
        },
      ];
    }
  }

  // Tier 4a: Quotes containing ellipses ("...", "…", "[...]").
  if (allowEllipsis && ELLIPSIS_DETECT_REGEX.test(quote)) {
    const ellipsisRanges = matchEllipsisQuote(
      content,
      quote,
      getLowerContent,
      getNormContent
    );
    if (ellipsisRanges.length > 0) {
      return ellipsisRanges;
    }
  }

  // Tier 4b: Bounded anchor fallback for longer quotes (>= 6 words).
  const anchorMatch = matchBoundedAnchors(
    normContent,
    normQuote,
    quote,
    content.length
  );
  if (anchorMatch) {
    return [anchorMatch];
  }

  return [];
}

function unwrapOuterQuotes(text: string): string | null {
  if (text.length < 2) return null;
  const first = text[0];
  const last = text[text.length - 1];
  for (const [open, close] of QUOTE_PAIRS) {
    if (first === open && last === close) {
      const inner = text.slice(1, -1).trim();
      if (inner.length > 0 && !inner.includes(close)) {
        return inner;
      }
    }
  }
  return null;
}

/**
 * Resolves verbatim or mildly normalized LLM quote snippets to sorted,
 * non-overlapping, clamped `[start, end)` highlight ranges in `content`.
 */
export function resolveHighlightRanges(
  content: string,
  quotes: string[]
): HighlightRange[] {
  if (
    typeof content !== "string" ||
    content.length === 0 ||
    !Array.isArray(quotes) ||
    quotes.length === 0
  ) {
    return [];
  }

  let cachedLowerContent: string | null = null;
  let cachedNormContent: NormalizedText | null = null;

  const getLowerContent = (): string => {
    if (cachedLowerContent === null) {
      cachedLowerContent = content.toLowerCase();
    }
    return cachedLowerContent;
  };

  const getNormContent = (): NormalizedText => {
    if (cachedNormContent === null) {
      cachedNormContent = normalizeText(content);
    }
    return cachedNormContent;
  };

  const seenQuotes = new Set<string>();
  const rawRanges: HighlightRange[] = [];

  for (const rawQuote of quotes) {
    if (typeof rawQuote !== "string") continue;

    const trimmed = rawQuote.trim();
    if (!isMeaningfulQuote(trimmed) || seenQuotes.has(trimmed)) {
      continue;
    }
    seenQuotes.add(trimmed);

    let matched = matchDirectQuote(
      content,
      trimmed,
      getLowerContent,
      getNormContent,
      true
    );

    if (matched.length === 0) {
      const unwrapped = unwrapOuterQuotes(trimmed);
      if (unwrapped && isMeaningfulQuote(unwrapped)) {
        matched = matchDirectQuote(
          content,
          unwrapped,
          getLowerContent,
          getNormContent,
          true
        );
      }
    }

    for (const range of matched) {
      rawRanges.push(range);
    }
  }

  if (rawRanges.length === 0) {
    return [];
  }

  // Clamp all ranges to [0, content.length] and enforce start < end.
  const clamped: HighlightRange[] = [];
  for (const range of rawRanges) {
    const start = Math.max(0, Math.min(content.length, range.start));
    const end = Math.max(0, Math.min(content.length, range.end));
    if (start < end) {
      clamped.push({
        start,
        end,
        quote: range.quote,
      });
    }
  }

  if (clamped.length === 0) {
    return [];
  }

  // Sort by start ascending, then end ascending.
  clamped.sort((a, b) => a.start - b.start || a.end - b.end);

  // Merge overlapping or immediately touching ranges (next.start <= prev.end).
  const merged: HighlightRange[] = [{ ...clamped[0] }];
  for (let i = 1; i < clamped.length; i++) {
    const next = clamped[i];
    const prev = merged[merged.length - 1];

    if (next.start <= prev.end) {
      if (next.end > prev.end) {
        prev.end = next.end;
      }
      prev.quote = content.slice(prev.start, prev.end);
    } else {
      merged.push({ ...next });
    }
  }

  return merged;
}
