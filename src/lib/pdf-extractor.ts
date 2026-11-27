import { sanitizeHref } from "@/lib/document-utils";

export interface ExtractedPdfPage {
  pageNumber: number;
  text: string;
  markdown: string;
}

export interface ExtractedPdfResult {
  markdown: string;
  pages: ExtractedPdfPage[];
  pageCount: number;
  title?: string;
}

/**
 * Quickly inspect a PDF buffer and return its page count without full text/style extraction.
 */
export async function getPdfPageCount(
  buffer: Buffer | Uint8Array
): Promise<number> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // Always copy bytes so pdf.js worker transfer never detaches the caller's Buffer
  const data = Uint8Array.from(buffer);

  const loadingTask = pdfjs.getDocument({
    data,
    useWorkerFetch: false,
    verbosity: 0,
  });

  try {
    const pdfDoc = await loadingTask.promise;
    return pdfDoc.numPages;
  } finally {
    await loadingTask.destroy();
  }
}

interface FontStyleInfo {
  bold: boolean;
  italic: boolean;
  mono: boolean;
}

interface LinkRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  url: string;
  matched: boolean;
}

interface RawTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  bold: boolean;
  italic: boolean;
  mono: boolean;
  linkUrl: string | null;
}

interface VisualLine {
  y: number;
  minX: number;
  maxX: number;
  avgHeight: number;
  items: RawTextItem[];
}

interface StyledRun {
  text: string;
  bold: boolean;
  italic: boolean;
  mono: boolean;
  linkUrl: string | null;
}

const BOLD_FONT_REGEX =
  /(bold|black|heavy|semibold|demibold|extrabold|ultrabold|demi\b|[-_,]b\b|[-_,]bd\b)/i;
const ITALIC_FONT_REGEX =
  /(italic|oblique|slanted|[-_,]i\b|[-_,]it\b|[-_,]bi\b)/i;
const MONO_FONT_REGEX =
  /(mono|courier|consolas|menlo|inconsolata|code|monospace|fixed)/i;

const BULLET_PREFIX_REGEX =
  /^\s*([•◦▪▫‣⁃●○■□❖➢➤►▸·])\s+(.+)$/;
const DASH_BULLET_REGEX = /^\s*[-–—*]\s+(.+)$/;
const ORDERED_LIST_REGEX = /^\s*(\d{1,3})[.)]\s+(.+)$/;
const INLINE_URL_REGEX = /(https?:\/\/[^\s<>()[\]]+(?:\([^\s<>()[\]]*\)|[^\s<>()[\].,;:!?'"`])*)/g;

function detectFontStyle(
  fontName: string,
  fontObj: Record<string, any> | null,
  styleEntry: Record<string, any> | null
): FontStyleInfo {
  const realName = String(fontObj?.name || fontName || "");
  const fallbackName = String(
    fontObj?.fallbackName || styleEntry?.fontFamily || ""
  );
  const combined = `${realName} ${fallbackName}`;

  const bold = Boolean(
    fontObj?.bold || fontObj?.black || BOLD_FONT_REGEX.test(realName)
  );
  const italic = Boolean(fontObj?.italic || ITALIC_FONT_REGEX.test(realName));
  const mono = MONO_FONT_REGEX.test(combined);

  return { bold, italic, mono };
}

function splitTextItemByLinks(
  item: Omit<RawTextItem, "linkUrl">,
  links: LinkRect[]
): RawTextItem[] {
  if (links.length === 0 || !item.str) {
    return [{ ...item, linkUrl: null }];
  }

  const itemY1 = item.y - item.height * 0.15;
  const itemY2 = item.y + item.height * 0.85;
  const itemH = Math.max(itemY2 - itemY1, 1);
  const itemX1 = item.x;
  const itemX2 = item.x + Math.max(item.width, 1);
  const itemW = Math.max(itemX2 - itemX1, 1);

  // Find all link annotations overlapping this text item vertically & horizontally
  const overlapping: { link: LinkRect; xStart: number; xEnd: number }[] = [];

  for (const link of links) {
    const linkH = Math.max(link.y2 - link.y1, 1);
    const overlapY = Math.min(itemY2, link.y2) - Math.max(itemY1, link.y1);
    if (overlapY < Math.min(itemH, linkH) * 0.4) {
      continue;
    }

    const xStart = Math.max(itemX1, link.x1 - 1);
    const xEnd = Math.min(itemX2, link.x2 + 1);
    if (xEnd - xStart > 1.5) {
      overlapping.push({ link, xStart, xEnd });
    }
  }

  if (overlapping.length === 0) {
    return [{ ...item, linkUrl: null }];
  }

  // If a single link covers almost the entire item, assign directly without splitting
  if (overlapping.length === 1) {
    const hit = overlapping[0];
    const coverage = (hit.xEnd - hit.xStart) / itemW;
    if (coverage >= 0.82) {
      hit.link.matched = true;
      return [{ ...item, linkUrl: hit.link.url }];
    }
  }

  // Partial overlap (e.g. pdf.js merged plain text + link text into one item):
  // split item.str proportionally by horizontal overlap, snapping to word boundaries.
  overlapping.sort((a, b) => a.xStart - b.xStart);

  const str = item.str;
  const len = str.length;
  const segments: RawTextItem[] = [];
  let charCursor = 0;

  const snapBoundary = (idx: number, preferLeft: boolean): number => {
    const clamped = Math.max(0, Math.min(len, idx));
    if (clamped === 0 || clamped === len) return clamped;
    if (/\s/.test(str[clamped]) || /\s/.test(str[clamped - 1])) return clamped;

    // Look within +/- 4 chars for a whitespace/punctuation boundary
    for (let d = 1; d <= 4; d++) {
      const left = clamped - d;
      const right = clamped + d;
      if (preferLeft) {
        if (left > 0 && /[\s(\[]/.test(str[left - 1])) return left;
        if (right < len && /[\s)\],.;:]/.test(str[right])) return right;
      } else {
        if (right < len && /[\s)\],.;:]/.test(str[right])) return right;
        if (left > 0 && /[\s(\[]/.test(str[left - 1])) return left;
      }
    }
    return clamped;
  };

  for (const hit of overlapping) {
    const rawStartIdx = Math.round(((hit.xStart - itemX1) / itemW) * len);
    const rawEndIdx = Math.round(((hit.xEnd - itemX1) / itemW) * len);

    const startIdx = Math.max(charCursor, snapBoundary(rawStartIdx, true));
    const endIdx = Math.max(startIdx, snapBoundary(rawEndIdx, false));

    if (startIdx > charCursor) {
      const beforeText = str.slice(charCursor, startIdx);
      const fracStart = charCursor / len;
      const fracEnd = startIdx / len;
      segments.push({
        ...item,
        str: beforeText,
        x: itemX1 + itemW * fracStart,
        width: itemW * (fracEnd - fracStart),
        linkUrl: null,
      });
    }

    if (endIdx > startIdx) {
      const linkText = str.slice(startIdx, endIdx);
      const fracStart = startIdx / len;
      const fracEnd = endIdx / len;
      hit.link.matched = true;
      segments.push({
        ...item,
        str: linkText,
        x: itemX1 + itemW * fracStart,
        width: itemW * (fracEnd - fracStart),
        linkUrl: hit.link.url,
      });
      charCursor = endIdx;
    }
  }

  if (charCursor < len) {
    const afterText = str.slice(charCursor);
    const fracStart = charCursor / len;
    segments.push({
      ...item,
      str: afterText,
      x: itemX1 + itemW * fracStart,
      width: itemW * (1 - fracStart),
      linkUrl: null,
    });
  }

  return segments.length > 0 ? segments : [{ ...item, linkUrl: null }];
}

function escapeLinkLabel(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\[/g, "\\[").replace(/\]/g, "\\]");
}

function escapeMarkdownInlineText(text: string): string {
  // Preserve readability while preventing accidental markdown syntax artifacts
  return text.replace(/([*_`~])/g, "\\$1");
}

function autolinkPlainSegment(text: string): string {
  let result = "";
  let lastIndex = 0;

  for (const match of text.matchAll(INLINE_URL_REGEX)) {
    const rawUrl = match[0];
    const start = match.index ?? 0;

    if (start > lastIndex) {
      result += escapeMarkdownInlineText(text.slice(lastIndex, start));
    }

    const safe = sanitizeHref(rawUrl);
    if (safe) {
      result += `[${escapeLinkLabel(rawUrl)}](${safe})`;
    } else {
      result += escapeMarkdownInlineText(rawUrl);
    }

    lastIndex = start + rawUrl.length;
  }

  if (lastIndex < text.length) {
    result += escapeMarkdownInlineText(text.slice(lastIndex));
  }

  return result;
}

function formatRunToMarkdown(
  run: StyledRun,
  options: { stripBold?: boolean; isCodeLine?: boolean } = {}
): string {
  const raw = run.text;
  if (!raw) return "";

  if (options.isCodeLine) {
    return raw;
  }

  // Keep leading/trailing spaces outside emphasis delimiters (**foo** not ** foo **)
  const leadingMatch = raw.match(/^\s+/);
  const trailingMatch = raw.match(/\s+$/);
  const leading = leadingMatch ? leadingMatch[0] : "";
  const trailing = trailingMatch ? trailingMatch[0] : "";
  const core = raw.trim();

  if (!core) return raw;

  if (run.linkUrl) {
    const label = escapeLinkLabel(core);
    let linked = `[${label}](${run.linkUrl})`;
    const applyBold = run.bold && !options.stripBold;
    if (applyBold && run.italic) {
      linked = `***${linked}***`;
    } else if (applyBold) {
      linked = `**${linked}**`;
    } else if (run.italic) {
      linked = `*${linked}*`;
    }
    return `${leading}${linked}${trailing}`;
  }

  if (run.mono) {
    const safeCode = core.replace(/`/g, "'");
    return `${leading}\`${safeCode}\`${trailing}`;
  }

  const escaped = autolinkPlainSegment(core);
  const applyBold = run.bold && !options.stripBold;

  if (applyBold && run.italic) {
    return `${leading}***${escaped}***${trailing}`;
  }
  if (applyBold) {
    return `${leading}**${escaped}**${trailing}`;
  }
  if (run.italic) {
    return `${leading}*${escaped}*${trailing}`;
  }

  return `${leading}${escaped}${trailing}`;
}

function buildLineRuns(line: VisualLine): {
  runs: StyledRun[];
  plainText: string;
  allBold: boolean;
  allMono: boolean;
} {
  const sorted = [...line.items].sort((a, b) => a.x - b.x);
  const runs: StyledRun[] = [];
  let plainText = "";
  let prevEndX: number | null = null;
  let prevHeight = line.avgHeight;
  let totalNonSpaceChars = 0;
  let boldChars = 0;
  let monoChars = 0;

  for (const item of sorted) {
    const text = item.str;
    if (!text) continue;

    let prefixSpace = "";
    if (prevEndX !== null) {
      const gap = item.x - prevEndX;
      const spaceThreshold = Math.max(1.2, prevHeight * 0.16);
      const prevEndsWithSpace = plainText.endsWith(" ") || plainText.endsWith("\t");
      const currStartsWithSpace = text.startsWith(" ") || text.startsWith("\t");

      if (gap > spaceThreshold && !prevEndsWithSpace && !currStartsWithSpace) {
        prefixSpace = " ";
      }
    }

    const segment = prefixSpace + text;
    plainText += segment;

    const nonSpaceCount = text.replace(/\s/g, "").length;
    totalNonSpaceChars += nonSpaceCount;
    if (item.bold) boldChars += nonSpaceCount;
    if (item.mono) monoChars += nonSpaceCount;

    const lastRun = runs[runs.length - 1];
    const sameStyle =
      lastRun &&
      lastRun.bold === item.bold &&
      lastRun.italic === item.italic &&
      lastRun.mono === item.mono &&
      lastRun.linkUrl === item.linkUrl;

    if (sameStyle) {
      lastRun.text += segment;
    } else if (prefixSpace && lastRun && !lastRun.linkUrl) {
      lastRun.text += prefixSpace;
      runs.push({
        text,
        bold: item.bold,
        italic: item.italic,
        mono: item.mono,
        linkUrl: item.linkUrl,
      });
    } else {
      runs.push({
        text: segment,
        bold: item.bold,
        italic: item.italic,
        mono: item.mono,
        linkUrl: item.linkUrl,
      });
    }

    prevEndX = item.x + Math.max(item.width, 0);
    prevHeight = item.height || prevHeight;
  }

  const allBold =
    totalNonSpaceChars > 0 && boldChars / totalNonSpaceChars >= 0.85;
  const allMono =
    totalNonSpaceChars > 0 && monoChars / totalNonSpaceChars >= 0.85;

  return {
    runs,
    plainText: plainText.replace(/\s+/g, " ").trim(),
    allBold,
    allMono,
  };
}

function groupItemsIntoVisualLines(items: RawTextItem[]): VisualLine[] {
  if (items.length === 0) return [];

  // Sort top-to-bottom (higher Y first in PDF coordinates), then left-to-right
  const sorted = [...items].sort((a, b) => {
    const yDiff = b.y - a.y;
    if (Math.abs(yDiff) > 1.5) return yDiff;
    return a.x - b.x;
  });

  const lines: VisualLine[] = [];

  for (const item of sorted) {
    let targetLine: VisualLine | null = null;
    let bestYDiff = Infinity;

    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 8); i--) {
      const candidate = lines[i];
      const tol = Math.max(
        2.5,
        Math.min(candidate.avgHeight, item.height) * 0.45
      );
      const diff = Math.abs(candidate.y - item.y);
      if (diff <= tol && diff < bestYDiff) {
        bestYDiff = diff;
        targetLine = candidate;
      }
    }

    if (targetLine) {
      targetLine.items.push(item);
      const count = targetLine.items.length;
      targetLine.y = (targetLine.y * (count - 1) + item.y) / count;
      targetLine.avgHeight =
        (targetLine.avgHeight * (count - 1) + item.height) / count;
      targetLine.minX = Math.min(targetLine.minX, item.x);
      targetLine.maxX = Math.max(targetLine.maxX, item.x + item.width);
    } else {
      lines.push({
        y: item.y,
        minX: item.x,
        maxX: item.x + item.width,
        avgHeight: item.height,
        items: [item],
      });
    }
  }

  // Final sort top-to-bottom by computed line baseline Y
  lines.sort((a, b) => b.y - a.y);
  return lines;
}

function computeModalFontSize(histogram: Map<number, number>): number {
  let modalSize = 11;
  let maxWeight = 0;

  for (const [size, weight] of histogram.entries()) {
    if (weight > maxWeight) {
      maxWeight = weight;
      modalSize = size;
    }
  }

  return modalSize;
}

function computeMedianLineGap(lines: VisualLine[]): number {
  const gaps: number[] = [];
  for (let i = 1; i < lines.length; i++) {
    const gap = lines[i - 1].y - lines[i].y;
    if (gap > 2 && gap < 60) {
      gaps.push(gap);
    }
  }
  if (gaps.length === 0) return 14;
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)];
}

function stripPrefixFromRuns(runs: StyledRun[], prefixLength: number): StyledRun[] {
  let remaining = prefixLength;
  const out: StyledRun[] = [];

  for (const run of runs) {
    if (remaining <= 0) {
      out.push(run);
      continue;
    }
    if (run.text.length <= remaining) {
      remaining -= run.text.length;
      continue;
    }
    out.push({
      ...run,
      text: run.text.slice(remaining),
    });
    remaining = 0;
  }

  return out;
}

/**
 * Extract structured Markdown (preserving headings, bold/italic, lists, code blocks,
 * paragraph structure, and clickable hyperlinks) along with per-page plain text
 * from a PDF buffer.
 */
export async function extractPdfWithFormatting(
  buffer: Buffer | Uint8Array
): Promise<ExtractedPdfResult> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // Copy bytes so pdf.js worker transfer never detaches the caller's Buffer
  const data = Uint8Array.from(buffer);

  const loadingTask = pdfjs.getDocument({
    data,
    useWorkerFetch: false,
    useSystemFonts: true,
    fontExtraProperties: true,
    verbosity: 0,
  });

  try {
    const pdfDoc = await loadingTask.promise;
    const numPages = pdfDoc.numPages;

    let pdfTitle: string | undefined;
    try {
      const metadata = await pdfDoc.getMetadata();
      const rawTitle = (metadata?.info as Record<string, unknown> | undefined)
        ?.Title;
      if (typeof rawTitle === "string" && rawTitle.trim().length > 0) {
        pdfTitle = rawTitle.trim();
      }
    } catch {
      // ignore metadata read errors
    }

    const fontHeightHistogram = new Map<number, number>();
    const rawPages: {
      pageNumber: number;
      lines: VisualLine[];
      links: LinkRect[];
    }[] = [];

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);

      // Populate commonObjs so fontExtraProperties exposes real PDF font names
      try {
        await page.getOperatorList();
      } catch {
        // Continue with fallback style heuristics if operator list fails
      }

      const [textContent, annotations] = await Promise.all([
        page.getTextContent(),
        page.getAnnotations().catch(() => [] as any[]),
      ]);

      const links: LinkRect[] = [];
      for (const ann of annotations as any[]) {
        if (ann?.subtype !== "Link") continue;
        const safeUrl = sanitizeHref(ann.url || ann.unsafeUrl);
        if (!safeUrl || !Array.isArray(ann.rect) || ann.rect.length < 4) {
          continue;
        }
        const [rx1, ry1, rx2, ry2] = ann.rect as number[];
        links.push({
          x1: Math.min(rx1, rx2),
          y1: Math.min(ry1, ry2),
          x2: Math.max(rx1, rx2),
          y2: Math.max(ry1, ry2),
          url: safeUrl,
          matched: false,
        });
      }

      const fontStyleCache = new Map<string, FontStyleInfo>();
      const styles = (textContent.styles || {}) as Record<string, any>;

      const getFontStyle = (fontName: string): FontStyleInfo => {
        const cached = fontStyleCache.get(fontName);
        if (cached) return cached;

        let fontObj: Record<string, any> | null = null;
        try {
          if (page.commonObjs?.has(fontName)) {
            fontObj = page.commonObjs.get(fontName);
          }
        } catch {
          fontObj = null;
        }

        const info = detectFontStyle(fontName, fontObj, styles[fontName] || null);
        fontStyleCache.set(fontName, info);
        return info;
      };

      const rawItems: RawTextItem[] = [];

      for (const item of textContent.items as any[]) {
        if (typeof item?.str !== "string" || item.str.length === 0) continue;

        const transform = Array.isArray(item.transform)
          ? item.transform
          : [10, 0, 0, 10, 0, 0];
        const scaleX = Math.hypot(transform[0] || 0, transform[1] || 0);
        const scaleY = Math.hypot(transform[2] || 0, transform[3] || 0);
        const height = scaleY || item.height || scaleX || 10;
        const width = typeof item.width === "number" ? item.width : 0;
        const x = Number(transform[4]) || 0;
        const y = Number(transform[5]) || 0;

        const style = getFontStyle(String(item.fontName || ""));

        const nonSpaceChars = item.str.replace(/\s/g, "").length;
        if (nonSpaceChars > 0) {
          const roundedHeight = Math.round(height * 2) / 2;
          fontHeightHistogram.set(
            roundedHeight,
            (fontHeightHistogram.get(roundedHeight) || 0) + nonSpaceChars
          );
        }

        const splitItems = splitTextItemByLinks(
          {
            str: item.str,
            x,
            y,
            width,
            height,
            bold: style.bold,
            italic: style.italic,
            mono: style.mono,
          },
          links
        );
        rawItems.push(...splitItems);
      }

      const lines = groupItemsIntoVisualLines(rawItems);
      rawPages.push({ pageNumber: pageNum, lines, links });
    }

    const bodyFontSize = computeModalFontSize(fontHeightHistogram);
    const extractedPages: ExtractedPdfPage[] = [];

    for (const rawPage of rawPages) {
      const { pageNumber, lines, links } = rawPage;
      if (lines.length === 0) {
        extractedPages.push({ pageNumber, text: "", markdown: "" });
        continue;
      }

      const medianGap = computeMedianLineGap(lines);
      const maxLineSpan = Math.max(
        ...lines.map((l) => Math.max(0, l.maxX - l.minX)),
        1
      );

      const blocks: string[] = [];
      const plainLines: string[] = [];

      let currentParagraph: string[] = [];
      let currentCodeLines: { minX: number; avgHeight: number; text: string }[] = [];
      let currentListItems: string[] = [];
      let prevLine: VisualLine | null = null;
      let prevLineSpan = 0;

      const flushParagraph = () => {
        if (currentParagraph.length > 0) {
          blocks.push(currentParagraph.join(" ").trim());
          currentParagraph = [];
        }
      };

      const flushCode = () => {
        if (currentCodeLines.length > 0) {
          const baseMinX = Math.min(...currentCodeLines.map((l) => l.minX));
          const renderedCode = currentCodeLines
            .map((l) => {
              const charW = Math.max(l.avgHeight * 0.6, 4);
              const spaces = Math.max(0, Math.round((l.minX - baseMinX) / charW));
              return `${" ".repeat(spaces)}${l.text}`;
            })
            .join("\n");
          blocks.push(`\`\`\`\n${renderedCode}\n\`\`\``);
          currentCodeLines = [];
        }
      };

      const flushList = () => {
        if (currentListItems.length > 0) {
          blocks.push(currentListItems.join("\n"));
          currentListItems = [];
        }
      };

      const flushAll = () => {
        flushParagraph();
        flushCode();
        flushList();
      };

      for (const line of lines) {
        const { runs, plainText, allBold, allMono } = buildLineRuns(line);
        if (!plainText) continue;

        plainLines.push(plainText);

        const lineSpan = Math.max(0, line.maxX - line.minX);
        const gapFromPrev = prevLine ? prevLine.y - line.y : 0;
        const isLargeGap =
          prevLine !== null &&
          gapFromPrev > Math.max(prevLine.avgHeight * 1.55, medianGap * 1.38);

        // 1. Heading detection by relative font size
        const ratio = line.avgHeight / Math.max(bodyFontSize, 1);
        let headingLevel = 0;
        if (plainText.length <= 180) {
          if (ratio >= 1.55) {
            headingLevel = 1;
          } else if (ratio >= 1.28) {
            headingLevel = 2;
          } else if (
            ratio >= 1.14 ||
            (allBold &&
              ratio >= 1.03 &&
              plainText.length <= 90 &&
              (prevLine === null || isLargeGap))
          ) {
            headingLevel = 3;
          }
        }

        if (headingLevel > 0) {
          flushAll();
          const headingMd = runs
            .map((run) => formatRunToMarkdown(run, { stripBold: true }))
            .join("")
            .replace(/\s+/g, " ")
            .trim();
          blocks.push(`${"#".repeat(headingLevel)} ${headingMd}`);
          prevLine = line;
          prevLineSpan = lineSpan;
          continue;
        }

        // 2. Monospace code lines
        if (allMono) {
          flushParagraph();
          flushList();
          const codeText = runs
            .map((run) => formatRunToMarkdown(run, { isCodeLine: true }))
            .join("");
          currentCodeLines.push({
            minX: line.minX,
            avgHeight: line.avgHeight,
            text: codeText,
          });
          prevLine = line;
          prevLineSpan = lineSpan;
          continue;
        } else {
          flushCode();
        }

        // Build formatted line Markdown
        const rawLineText = runs.map((r) => r.text).join("");
        const lineMarkdown = runs
          .map((run) => formatRunToMarkdown(run))
          .join("")
          .replace(/[ \t]+/g, " ")
          .trim();

        // 3. List item detection (strip marker from raw runs so bold bullets don't duplicate)
        const bulletPrefixMatch = rawLineText.match(
          /^\s*(?:[•◦▪▫‣⁃●○■□❖➢➤►▸·]|[-–—*])\s+/
        );
        const orderedPrefixMatch = rawLineText.match(/^\s*(\d{1,3})[.)]\s+/);

        if (bulletPrefixMatch && bulletPrefixMatch[0].length < rawLineText.length) {
          flushParagraph();
          const strippedRuns = stripPrefixFromRuns(
            runs,
            bulletPrefixMatch[0].length
          );
          const cleanedMd = strippedRuns
            .map((run) => formatRunToMarkdown(run))
            .join("")
            .replace(/[ \t]+/g, " ")
            .trim();
          currentListItems.push(`- ${cleanedMd}`);
          prevLine = line;
          prevLineSpan = lineSpan;
          continue;
        }

        if (orderedPrefixMatch && orderedPrefixMatch[0].length < rawLineText.length) {
          flushParagraph();
          const num = orderedPrefixMatch[1];
          const strippedRuns = stripPrefixFromRuns(
            runs,
            orderedPrefixMatch[0].length
          );
          const cleanedMd = strippedRuns
            .map((run) => formatRunToMarkdown(run))
            .join("")
            .replace(/[ \t]+/g, " ")
            .trim();
          currentListItems.push(`${num}. ${cleanedMd}`);
          prevLine = line;
          prevLineSpan = lineSpan;
          continue;
        }

        // Continuation line of an active list item (indented and small gap)
        if (
          currentListItems.length > 0 &&
          !isLargeGap &&
          prevLine &&
          line.minX >= prevLine.minX + 6
        ) {
          currentListItems[currentListItems.length - 1] += ` ${lineMarkdown}`;
          prevLine = line;
          prevLineSpan = lineSpan;
          continue;
        } else {
          flushList();
        }

        // 4. Paragraph grouping vs structured short-line preservation
        const prevWasShortStructuredLine =
          prevLine !== null &&
          prevLineSpan < maxLineSpan * 0.55 &&
          !/[,;]$/.test(currentParagraph[currentParagraph.length - 1] || "");

        if (isLargeGap || prevWasShortStructuredLine) {
          flushParagraph();
        }

        currentParagraph.push(lineMarkdown);
        prevLine = line;
        prevLineSpan = lineSpan;
      }

      flushAll();

      // Preserve any PDF hyperlink annotations whose rects didn't overlap text (e.g., icon/image links)
      const emittedUrls = new Set(
        links.filter((l) => l.matched).map((l) => l.url)
      );
      const unmatchedUrls = Array.from(
        new Set(
          links
            .filter((l) => !l.matched && !emittedUrls.has(l.url))
            .map((l) => l.url)
        )
      );

      if (unmatchedUrls.length > 0) {
        blocks.push(
          unmatchedUrls.map((u) => `- [${escapeLinkLabel(u)}](${u})`).join("\n")
        );
      }

      extractedPages.push({
        pageNumber,
        text: plainLines.join("\n"),
        markdown: blocks.join("\n\n").trim(),
      });
    }

    const combinedMarkdown = extractedPages
      .map((p) => p.markdown)
      .filter((md) => md.length > 0)
      .join("\n\n---\n\n")
      .trim();

    return {
      markdown: combinedMarkdown,
      pages: extractedPages,
      pageCount: numPages,
      title: pdfTitle,
    };
  } finally {
    await loadingTask.destroy();
  }
}
