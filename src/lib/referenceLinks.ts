import { sanitizeHref } from "@/lib/document-utils";

export type NormalizedRange = {
  start: number;
  end: number;
};

export type LinkSpan = {
  /** Half-open range [start, end) in the original content string */
  start: number;
  end: number;
  /** Half-open range [labelStart, labelEnd) in the original content string */
  labelStart: number;
  labelEnd: number;
  /** Validated safe href (http:, https:, or mailto:) */
  href: string;
  /** How the link was matched */
  kind: "markdown" | "autolink" | "bare";
};

export type ContentPiece =
  | {
      type: "text";
      start: number;
      end: number;
    }
  | {
      type: "link";
      start: number;
      end: number;
      labelStart: number;
      labelEnd: number;
      href: string;
      kind: "markdown" | "autolink" | "bare";
    };

export type RenderInlineSegment =
  | {
      type: "text";
      text: string;
      key: string;
    }
  | {
      type: "link";
      text: string;
      href: string;
      key: string;
    };

const TRAILING_URL_PUNCTUATION = new Set([".", ",", ";", ":", "!", "?", "]", "}"]);
const BARE_URL_STOP_CHARS = new Set(["<", ">", '"', "'", "`"]);
const WORD_CHAR_REGEX = /[\p{L}\p{N}_]/u;

function isEscaped(text: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i--) {
    backslashes++;
  }
  return backslashes % 2 === 1;
}

function unescapeMarkdownLabel(label: string): string {
  return label.replace(/\\([\\[\]()*_`~])/g, "$1");
}

function isHttpOrHttpsHref(href: string): boolean {
  return /^https?:\/\//i.test(href);
}

/**
 * Formats a raw URL into a clean, compact display string (stripping protocol and www.)
 * while preserving readability in narrow sidebar cards.
 */
export function formatCompactUrl(rawUrl: string, maxLength = 54): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return trimmed;

  if (/^mailto:/i.test(trimmed)) {
    const email = trimmed.slice(7);
    return email.length > maxLength
      ? `${email.slice(0, maxLength - 1)}…`
      : email;
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./i, "");
    const port = parsed.port ? `:${parsed.port}` : "";
    let path = parsed.pathname === "/" ? "" : parsed.pathname;
    try {
      path = decodeURI(path);
    } catch {
      // keep raw path if malformed escape sequence
    }
    const suffix = `${path}${parsed.search}${parsed.hash}`;
    const full = `${host}${port}${suffix}`;

    if (full.length <= maxLength) {
      return full;
    }

    const hostPart = `${host}${port}`;
    if (hostPart.length >= maxLength - 3) {
      return `${hostPart.slice(0, maxLength - 1)}…`;
    }

    const remaining = maxLength - hostPart.length - 1;
    return `${hostPart}${suffix.slice(0, remaining)}…`;
  } catch {
    const stripped = trimmed.replace(/^https?:\/\/(?:www\.)?/i, "");
    return stripped.length > maxLength
      ? `${stripped.slice(0, maxLength - 1)}…`
      : stripped;
  }
}

/**
 * Extracts a safe http(s) URL from a direct URL string or a prefixed source string
 * such as `Url: https://example.com/article: chunk 0`.
 */
export function extractHttpUrl(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const direct = sanitizeHref(trimmed);
  if (direct && isHttpOrHttpsHref(direct)) {
    return direct;
  }

  const match = trimmed.match(/https?:\/\/[^\s<>"'`]+/i);
  if (!match) return null;

  let candidate = match[0];
  while (candidate.length > 0) {
    const lastChar = candidate[candidate.length - 1];
    if (TRAILING_URL_PUNCTUATION.has(lastChar)) {
      candidate = candidate.slice(0, -1);
      continue;
    }
    if (lastChar === ")") {
      const opens = (candidate.match(/\(/g) ?? []).length;
      const closes = (candidate.match(/\)/g) ?? []).length;
      if (closes > opens) {
        candidate = candidate.slice(0, -1);
        continue;
      }
    }
    break;
  }

  const safe = sanitizeHref(candidate);
  return safe && isHttpOrHttpsHref(safe) ? safe : null;
}

/**
 * Parses a Markdown inline link `[label](url)` starting at `bracketIndex`.
 * When `allowEmptyLabel` is true, also accepts empty labels (used for `![](url)`).
 */
function tryParseMarkdownLink(
  content: string,
  bracketIndex: number,
  allowEmptyLabel = false
): LinkSpan | null {
  const len = content.length;
  let bracketDepth = 1;
  let closeBracket = -1;

  for (let i = bracketIndex + 1; i < len; i++) {
    const ch = content[i];
    if (ch === "\\") {
      i++; // skip escaped character
      continue;
    }
    // Don't span across blank lines (paragraph boundary)
    if (ch === "\n" && content[i + 1] === "\n") {
      return null;
    }
    if (ch === "[") {
      bracketDepth++;
    } else if (ch === "]") {
      bracketDepth--;
      if (bracketDepth === 0) {
        closeBracket = i;
        break;
      }
    }
  }

  if (
    closeBracket === -1 ||
    (!allowEmptyLabel && closeBracket <= bracketIndex + 1)
  ) {
    return null;
  }

  if (content[closeBracket + 1] !== "(") {
    return null;
  }

  let cursor = closeBracket + 2;
  while (cursor < len && (content[cursor] === " " || content[cursor] === "\t")) {
    cursor++;
  }

  if (cursor >= len) return null;

  let rawUrl = "";
  let closeParen = -1;

  if (content[cursor] === "<") {
    // Angle-bracketed destination: [label](<https://example.com>)
    const angleEnd = content.indexOf(">", cursor + 1);
    if (angleEnd === -1) return null;
    const insideAngle = content.slice(cursor + 1, angleEnd);
    if (insideAngle.includes("\n")) return null;
    rawUrl = insideAngle.trim();
    cursor = angleEnd + 1;
  } else {
    // Standard destination with balanced parenthesis support
    const urlStart = cursor;
    let parenDepth = 0;

    while (cursor < len) {
      const ch = content[cursor];
      if (ch === "\n" || ch === "\r") {
        return null;
      }
      if (ch === " " || ch === "\t") {
        break;
      }
      if (ch === "(") {
        parenDepth++;
      } else if (ch === ")") {
        if (parenDepth === 0) {
          closeParen = cursor;
          break;
        }
        parenDepth--;
      }
      cursor++;
    }

    rawUrl = content.slice(urlStart, cursor).trim();
  }

  // Handle optional title before closing ')'
  if (closeParen === -1) {
    while (
      cursor < len &&
      (content[cursor] === " " || content[cursor] === "\t")
    ) {
      cursor++;
    }
    if (cursor < len && (content[cursor] === '"' || content[cursor] === "'")) {
      const quote = content[cursor];
      cursor++;
      while (cursor < len && content[cursor] !== quote) {
        if (content[cursor] === "\\") cursor++;
        if (content[cursor] === "\n") return null;
        cursor++;
      }
      if (cursor >= len || content[cursor] !== quote) return null;
      cursor++;
      while (
        cursor < len &&
        (content[cursor] === " " || content[cursor] === "\t")
      ) {
        cursor++;
      }
    }
    if (cursor < len && content[cursor] === ")") {
      closeParen = cursor;
    }
  }

  if (closeParen === -1 || !rawUrl) {
    return null;
  }

  const safeHref = sanitizeHref(rawUrl);
  if (!safeHref) {
    return null;
  }

  return {
    start: bracketIndex,
    end: closeParen + 1,
    labelStart: bracketIndex + 1,
    labelEnd: closeBracket,
    href: safeHref,
    kind: "markdown",
  };
}

/**
 * Parses an angle-bracket autolink like `<https://example.com>` or `<mailto:a@b.com>`.
 */
function tryParseAutolink(
  content: string,
  startIndex: number
): LinkSpan | null {
  const rest = content.slice(startIndex + 1);
  if (!/^(?:https?:\/\/|mailto:)/i.test(rest)) {
    return null;
  }

  const closeAngle = content.indexOf(">", startIndex + 1);
  if (closeAngle === -1) return null;

  const rawUrl = content.slice(startIndex + 1, closeAngle);
  if (/\s/.test(rawUrl)) return null;

  const safeHref = sanitizeHref(rawUrl);
  if (!safeHref) return null;

  return {
    start: startIndex,
    end: closeAngle + 1,
    labelStart: startIndex + 1,
    labelEnd: closeAngle,
    href: safeHref,
    kind: "autolink",
  };
}

/**
 * Parses a bare `http://` or `https://` URL starting at `startIndex`.
 */
function tryParseBareUrl(content: string, startIndex: number): LinkSpan | null {
  if (startIndex > 0 && WORD_CHAR_REGEX.test(content[startIndex - 1])) {
    return null;
  }

  const slice = content.slice(startIndex, startIndex + 8).toLowerCase();
  if (!slice.startsWith("https://") && !slice.startsWith("http://")) {
    return null;
  }

  let end = startIndex;
  while (end < content.length) {
    const ch = content[end];
    if (/\s/.test(ch) || BARE_URL_STOP_CHARS.has(ch)) {
      break;
    }
    end++;
  }

  let candidate = content.slice(startIndex, end);
  while (candidate.length > 0) {
    const lastChar = candidate[candidate.length - 1];
    if (TRAILING_URL_PUNCTUATION.has(lastChar)) {
      candidate = candidate.slice(0, -1);
      end--;
      continue;
    }
    if (lastChar === ")") {
      const opens = (candidate.match(/\(/g) ?? []).length;
      const closes = (candidate.match(/\)/g) ?? []).length;
      if (closes > opens) {
        candidate = candidate.slice(0, -1);
        end--;
        continue;
      }
    }
    break;
  }

  const safeHref = sanitizeHref(candidate);
  if (!safeHref) return null;

  return {
    start: startIndex,
    end,
    labelStart: startIndex,
    labelEnd: end,
    href: safeHref,
    kind: "bare",
  };
}

/**
 * Scans `content` for non-overlapping Markdown links, angle-bracket autolinks, and bare URLs.
 */
export function extractLinkSpans(content: string): LinkSpan[] {
  if (!content) return [];

  const spans: LinkSpan[] = [];
  let i = 0;

  while (i < content.length) {
    const ch = content[i];

    if (ch === "!" && content[i + 1] === "[" && !isEscaped(content, i)) {
      const imgLink = tryParseMarkdownLink(content, i + 1, true);
      if (imgLink) {
        if (imgLink.labelEnd > imgLink.labelStart) {
          spans.push({ ...imgLink, start: i });
        }
        i = imgLink.end;
        continue;
      }
    } else if (ch === "[" && !isEscaped(content, i)) {
      const mdLink = tryParseMarkdownLink(content, i);
      if (mdLink) {
        spans.push(mdLink);
        i = mdLink.end;
        continue;
      }
    } else if (ch === "<") {
      const autoLink = tryParseAutolink(content, i);
      if (autoLink) {
        spans.push(autoLink);
        i = autoLink.end;
        continue;
      }
    } else if (ch === "h" || ch === "H") {
      const bareLink = tryParseBareUrl(content, i);
      if (bareLink) {
        spans.push(bareLink);
        i = bareLink.end;
        continue;
      }
    }

    i++;
  }

  return spans;
}

/**
 * Partitions `content` into contiguous text and link pieces covering `[0, content.length)`.
 */
export function buildContentPieces(
  content: string,
  linkSpans: LinkSpan[]
): ContentPiece[] {
  if (!content) return [];
  if (linkSpans.length === 0) {
    return [{ type: "text", start: 0, end: content.length }];
  }

  const pieces: ContentPiece[] = [];
  let cursor = 0;

  for (const span of linkSpans) {
    if (span.start > cursor) {
      pieces.push({ type: "text", start: cursor, end: span.start });
    }
    pieces.push({
      type: "link",
      start: span.start,
      end: span.end,
      labelStart: span.labelStart,
      labelEnd: span.labelEnd,
      href: span.href,
      kind: span.kind,
    });
    cursor = span.end;
  }

  if (cursor < content.length) {
    pieces.push({ type: "text", start: cursor, end: content.length });
  }

  return pieces;
}

/**
 * Adjusts normalized highlight ranges so a highlight that falls solely within
 * invisible Markdown link syntax (e.g. inside `(https://...)`) snaps to the
 * link's visible label instead of rendering an empty highlight.
 */
export function alignHighlightsWithLinks(
  ranges: NormalizedRange[],
  linkSpans: LinkSpan[]
): NormalizedRange[] {
  if (ranges.length === 0 || linkSpans.length === 0) {
    return ranges;
  }

  const adjusted = ranges.map((range) => {
    for (const link of linkSpans) {
      if (range.start >= link.start && range.end <= link.end) {
        const visStart = Math.max(range.start, link.labelStart);
        const visEnd = Math.min(range.end, link.labelEnd);
        if (visStart >= visEnd) {
          return { start: link.labelStart, end: link.labelEnd };
        }
        break;
      }
    }
    return { ...range };
  });

  adjusted.sort((a, b) => a.start - b.start || a.end - b.end);

  const merged: NormalizedRange[] = [adjusted[0]];
  for (let i = 1; i < adjusted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = adjusted[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push(curr);
    }
  }

  return merged.filter((range) => {
    // Ensure the range contains at least one visible character outside hidden link syntax
    let cursor = range.start;
    for (const link of linkSpans) {
      if (link.end <= cursor) continue;
      if (link.start >= range.end) break;
      if (link.start > cursor) return true; // plain text before this link
      const visStart = Math.max(cursor, link.labelStart);
      const visEnd = Math.min(range.end, link.labelEnd);
      if (visStart < visEnd) return true; // visible label text inside this link
      cursor = Math.max(cursor, link.end);
    }
    return cursor < range.end;
  });
}

/**
 * Slices pre-computed `ContentPiece`s into inline text/link segments for the
 * given half-open original character range `[rangeStart, rangeEnd)`.
 */
export function slicePiecesForRange(
  content: string,
  pieces: ContentPiece[],
  rangeStart: number,
  rangeEnd: number,
  keyPrefix: string
): RenderInlineSegment[] {
  if (rangeStart >= rangeEnd) return [];

  const segments: RenderInlineSegment[] = [];

  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    if (piece.end <= rangeStart) continue;
    if (piece.start >= rangeEnd) break;

    if (piece.type === "text") {
      const segStart = Math.max(piece.start, rangeStart);
      const segEnd = Math.min(piece.end, rangeEnd);
      if (segStart < segEnd) {
        segments.push({
          type: "text",
          text: content.slice(segStart, segEnd),
          key: `${keyPrefix}-t-${i}-${segStart}`,
        });
      }
    } else {
      const visStart = Math.max(piece.labelStart, rangeStart);
      const visEnd = Math.min(piece.labelEnd, rangeEnd);
      if (visStart < visEnd) {
        const rawSlice = content.slice(visStart, visEnd);
        const coversWholeLabel =
          visStart === piece.labelStart && visEnd === piece.labelEnd;

        let displayText =
          piece.kind === "markdown"
            ? unescapeMarkdownLabel(rawSlice)
            : rawSlice;

        // Compact very long raw URLs when rendering the full link label
        if (
          coversWholeLabel &&
          (piece.kind !== "markdown" ||
            /^(?:https?:\/\/|mailto:)/i.test(displayText.trim()))
        ) {
          displayText = formatCompactUrl(displayText);
        }

        segments.push({
          type: "link",
          text: displayText,
          href: piece.href,
          key: `${keyPrefix}-a-${i}-${visStart}`,
        });
      }
    }
  }

  return segments;
}
