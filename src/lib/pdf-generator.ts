import path from "path";
import fs from "fs";
import PDFDocument from "pdfkit";
import { marked, type Token, type Tokens } from "marked";
import { sanitizeHref } from "@/lib/document-utils";

export interface GeneratePdfOptions {
  title: string;
  classroomName?: string | null;
  markdown: string;
  sourceUrl?: string | null;
  createdAt?: Date | string | null;
}

interface InlineSpan {
  text: string;
  bold: boolean;
  italic: boolean;
  mono: boolean;
  strike: boolean;
  link?: string | null;
  lineBreak?: boolean;
}

interface InlineStyleState {
  bold: boolean;
  italic: boolean;
  mono: boolean;
  strike: boolean;
  link?: string | null;
}

const COLORS = {
  heading: "#0f172a",
  subheading: "#1e293b",
  body: "#1f2937",
  muted: "#64748b",
  link: "#2563eb",
  inlineCode: "#334155",
  codeText: "#0f172a",
  codeBg: "#f8fafc",
  codeBorder: "#cbd5e1",
  headerBg: "#f8fafc",
  headerBorder: "#e2e8f0",
  quoteBorder: "#3b82f6",
  quoteText: "#475569",
  tableHeaderBg: "#f1f5f9",
  tableStripeBg: "#f8fafc",
  tableBorder: "#cbd5e1",
  divider: "#e2e8f0",
};

const FONT_NAMES = {
  regular: "DocRegular",
  bold: "DocBold",
  italic: "DocItalic",
  boldItalic: "DocBoldItalic",
  mono: "DocMono",
  monoBold: "DocMonoBold",
} as const;

interface LoadedFontBuffers {
  regular: Buffer;
  bold: Buffer;
  italic: Buffer;
  boldItalic: Buffer;
  mono: Buffer;
  monoBold: Buffer;
}

let cachedFontBuffers: LoadedFontBuffers | null | undefined = undefined;

function resolveFontDir(): string | null {
  const candidates = [
    path.join(process.cwd(), "node_modules", "dejavu-fonts-ttf", "ttf"),
    path.join(
      process.cwd(),
      ".next",
      "server",
      "node_modules",
      "dejavu-fonts-ttf",
      "ttf"
    ),
  ];

  for (const dir of candidates) {
    try {
      if (fs.existsSync(path.join(dir, "DejaVuSans.ttf"))) {
        return dir;
      }
    } catch {
      // continue checking candidates
    }
  }
  return null;
}

function getFontBuffers(): LoadedFontBuffers | null {
  if (cachedFontBuffers !== undefined) {
    return cachedFontBuffers;
  }

  const fontDir = resolveFontDir();
  if (!fontDir) {
    cachedFontBuffers = null;
    return null;
  }

  try {
    cachedFontBuffers = {
      regular: fs.readFileSync(path.join(fontDir, "DejaVuSans.ttf")),
      bold: fs.readFileSync(path.join(fontDir, "DejaVuSans-Bold.ttf")),
      italic: fs.readFileSync(path.join(fontDir, "DejaVuSans-Oblique.ttf")),
      boldItalic: fs.readFileSync(
        path.join(fontDir, "DejaVuSans-BoldOblique.ttf")
      ),
      mono: fs.readFileSync(path.join(fontDir, "DejaVuSansMono.ttf")),
      monoBold: fs.readFileSync(path.join(fontDir, "DejaVuSansMono-Bold.ttf")),
    };
    return cachedFontBuffers;
  } catch (err) {
    console.warn("[pdf-generator] Failed to preload DejaVu TTF fonts:", err);
    cachedFontBuffers = null;
    return null;
  }
}

function registerFonts(
  doc: PDFKit.PDFDocument,
  buffers: LoadedFontBuffers | null
): {
  regular: string;
  bold: string;
  italic: string;
  boldItalic: string;
  mono: string;
  monoBold: string;
} {
  if (!buffers) {
    return {
      regular: "Helvetica",
      bold: "Helvetica-Bold",
      italic: "Helvetica-Oblique",
      boldItalic: "Helvetica-BoldOblique",
      mono: "Courier",
      monoBold: "Courier-Bold",
    };
  }

  doc.registerFont(FONT_NAMES.regular, buffers.regular);
  doc.registerFont(FONT_NAMES.bold, buffers.bold);
  doc.registerFont(FONT_NAMES.italic, buffers.italic);
  doc.registerFont(FONT_NAMES.boldItalic, buffers.boldItalic);
  doc.registerFont(FONT_NAMES.mono, buffers.mono);
  doc.registerFont(FONT_NAMES.monoBold, buffers.monoBold);

  return FONT_NAMES;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    });
}

/**
 * Push a text string into spans, splitting on embedded newlines so PDFKit never
 * receives a literal `\n` inside a `continued: true` text chain (which causes
 * PDFKit's line wrapper to miscalculate X coordinates and overlap text).
 */
function pushTextWithLineBreaks(
  spans: InlineSpan[],
  rawText: string,
  state: InlineStyleState
) {
  const normalized = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (!normalized.includes("\n")) {
    if (normalized.length > 0) {
      spans.push({ text: normalized, ...state });
    }
    return;
  }

  const parts = normalized.split("\n");
  parts.forEach((part, idx) => {
    const cleaned = part.replace(/[ \t]{2,}/g, " ");
    if (cleaned.length > 0) {
      spans.push({ text: cleaned, ...state });
    }
    if (idx < parts.length - 1) {
      spans.push({ text: "", ...state, lineBreak: true });
    }
  });
}

function flattenInlineTokens(
  tokens: Token[] | undefined,
  state: InlineStyleState = {
    bold: false,
    italic: false,
    mono: false,
    strike: false,
    link: null,
  }
): InlineSpan[] {
  if (!tokens || tokens.length === 0) return [];
  const spans: InlineSpan[] = [];

  for (const token of tokens) {
    switch (token.type) {
      case "text": {
        const textToken = token as Tokens.Text;
        if (textToken.tokens && textToken.tokens.length > 0) {
          spans.push(...flattenInlineTokens(textToken.tokens, state));
        } else if (textToken.text) {
          pushTextWithLineBreaks(
            spans,
            decodeHtmlEntities(textToken.text),
            state
          );
        }
        break;
      }
      case "escape": {
        const esc = token as Tokens.Escape;
        pushTextWithLineBreaks(spans, decodeHtmlEntities(esc.text), state);
        break;
      }
      case "strong": {
        const strong = token as Tokens.Strong;
        spans.push(
          ...flattenInlineTokens(strong.tokens, { ...state, bold: true })
        );
        break;
      }
      case "em": {
        const em = token as Tokens.Em;
        spans.push(
          ...flattenInlineTokens(em.tokens, { ...state, italic: true })
        );
        break;
      }
      case "del": {
        const del = token as Tokens.Del;
        // Only treat double-tilde `~~...~~` as strikethrough; single `~...~`
        // frequently occurs in scientific/math text meaning "approximately" (e.g. "~37 ... ~6").
        if (del.raw && del.raw.startsWith("~~")) {
          spans.push(
            ...flattenInlineTokens(del.tokens, { ...state, strike: true })
          );
        } else {
          spans.push({ text: "~", ...state });
          spans.push(...flattenInlineTokens(del.tokens, state));
          spans.push({ text: "~", ...state });
        }
        break;
      }
      case "codespan": {
        const code = token as Tokens.Codespan;
        pushTextWithLineBreaks(spans, decodeHtmlEntities(code.text), {
          ...state,
          mono: true,
        });
        break;
      }
      case "link": {
        const link = token as Tokens.Link;
        const safeHref = sanitizeHref(link.href);
        const childTokens =
          link.tokens && link.tokens.length > 0
            ? link.tokens
            : [
                {
                  type: "text",
                  raw: link.text || link.href,
                  text: link.text || link.href,
                } as Token,
              ];
        spans.push(
          ...flattenInlineTokens(childTokens, {
            ...state,
            link: safeHref || state.link,
          })
        );
        break;
      }
      case "image": {
        const img = token as Tokens.Image;
        const alt = img.text?.trim() || "";
        // Skip Jina Reader's generic auto-numbered image placeholders ("Image 1", "Image 2")
        if (!alt || /^image\s*\d*$/i.test(alt)) {
          break;
        }
        const safeHref = sanitizeHref(img.href);
        spans.push({
          text: ` [${alt}] `,
          ...state,
          italic: true,
          link: safeHref || state.link,
        });
        break;
      }
      case "br": {
        spans.push({ text: "", ...state, lineBreak: true });
        break;
      }
      case "html": {
        const htmlToken = token as Tokens.HTML;
        if (/^<br\s*\/?>$/i.test(htmlToken.text.trim())) {
          spans.push({ text: "", ...state, lineBreak: true });
          break;
        }
        const stripped = decodeHtmlEntities(
          htmlToken.text.replace(/<[^>]+>/g, " ")
        ).replace(/\s+/g, " ");
        if (stripped.trim()) {
          pushTextWithLineBreaks(spans, stripped, state);
        }
        break;
      }
      default: {
        const rawText = (token as { text?: string }).text;
        if (rawText) {
          pushTextWithLineBreaks(spans, decodeHtmlEntities(rawText), state);
        }
        break;
      }
    }
  }

  return spans;
}

function getInlinePlainText(tokens: Token[] | undefined): string {
  return flattenInlineTokens(tokens)
    .map((s) => (s.lineBreak ? "\n" : s.text))
    .join("")
    .trim();
}

/**
 * Normalize common scraped Markdown quirks (e.g., inline bullets glued directly
 * onto a label like `Location*   [Cloud](...)` from Wikipedia infoboxes) so
 * block structure renders cleanly without cramped lines.
 */
function preprocessMarkdown(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    // Separate inline infobox label + `*   ` (starting with an actual word/letter,
    // never indented sub-bullets like `    *   `) onto a clean new list line
    .replace(/^([A-Za-z0-9][^\n*]{0,55}?[A-Za-z0-9)\]])\*[ \t]{2,}/gm, "$1:\n- ")
    // Remove invisible zero-width chars that can confuse glyph width calculations
    .replace(/[\u200B-\u200D\uFEFF]/g, "");
}

/**
 * Generate a formatted PDF Buffer containing the document title, optional classroom &
 * source metadata, full Markdown formatting, and clickable PDF hyperlinks.
 */
export async function generateFormattedPdf(
  options: GeneratePdfOptions
): Promise<Buffer> {
  const { title, classroomName, markdown, sourceUrl, createdAt } = options;

  return new Promise<Buffer>((resolve, reject) => {
    try {
      const fontBuffers = getFontBuffers();

      // Pass the embedded TTF buffer as the initial font when available so PDFKit's
      // constructor never attempts to dynamically require standard-fonts/Helvetica.cjs
      // in serverless/Vercel bundles.
      const doc = new PDFDocument({
        size: "A4",
        margins: { top: 54, bottom: 58, left: 52, right: 52 },
        bufferPages: true,
        ...(fontBuffers
          ? { font: fontBuffers.regular as unknown as string }
          : {}),
        info: {
          Title: title || "Document",
          Author: "Aiversety",
          Subject: classroomName || title || "Exported Document",
        },
      });

      const chunks: Buffer[] = [];
      doc.on("data", (chunk: Buffer) => chunks.push(chunk));
      doc.on("error", reject);
      doc.on("end", () => resolve(Buffer.concat(chunks)));

      const fonts = registerFonts(doc, fontBuffers);
      const pageLeft = doc.page.margins.left;
      const pageRight = doc.page.width - doc.page.margins.right;
      const contentWidth = pageRight - pageLeft;

      const getBottomLimit = () => doc.page.height - doc.page.margins.bottom;

      const ensureSpace = (neededHeight: number) => {
        if (doc.y + neededHeight > getBottomLimit()) {
          doc.addPage();
        }
      };

      const pickFont = (span: InlineSpan): string => {
        if (span.mono) return span.bold ? fonts.monoBold : fonts.mono;
        if (span.bold && span.italic) return fonts.boldItalic;
        if (span.bold) return fonts.bold;
        if (span.italic) return fonts.italic;
        return fonts.regular;
      };

      /**
       * Render an array of styled inline spans cleanly.
       * Guarantees:
       *  - Zero embedded `\n` inside PDFKit `continued: true` chains (eliminates X/Y overlap)
       *  - Explicit `link: null` reset on non-link spans (prevents hyperlink bleed)
       *  - Consecutive identical-style spans are coalesced for cleaner kerning & fewer PDF ops
       */
      const renderInlineSpans = (
        rawSpans: InlineSpan[],
        opts: {
          x: number;
          width: number;
          fontSize: number;
          defaultColor: string;
          lineGap?: number;
          align?: "left" | "center" | "right" | "justify";
        }
      ) => {
        if (rawSpans.length === 0) return;

        // Split into explicit line-break groups and strip any stray newlines defensively
        const groups: InlineSpan[][] = [[]];
        for (const span of rawSpans) {
          if (span.lineBreak) {
            groups.push([]);
            continue;
          }
          const safeText = span.text.replace(/[\r\n]+/g, " ");
          if (safeText.length === 0) continue;

          const currentGroup = groups[groups.length - 1];
          const prev = currentGroup[currentGroup.length - 1];
          if (
            prev &&
            prev.bold === span.bold &&
            prev.italic === span.italic &&
            prev.mono === span.mono &&
            prev.strike === span.strike &&
            (prev.link ?? null) === (span.link ?? null)
          ) {
            prev.text += safeText;
          } else {
            currentGroup.push({ ...span, text: safeText });
          }
        }

        // Trim leading whitespace on each new visual group and skip completely empty groups
        const nonEmptyGroups: InlineSpan[][] = [];
        for (const group of groups) {
          while (group.length > 0 && group[0].text.trim().length === 0) {
            group.shift();
          }
          if (group.length > 0) {
            group[0] = { ...group[0], text: group[0].text.replace(/^[ \t]+/, "") };
            if (group[0].text.length === 0) group.shift();
          }
          if (group.length > 0) {
            nonEmptyGroups.push(group);
          }
        }

        for (let gIdx = 0; gIdx < nonEmptyGroups.length; gIdx++) {
          const group = nonEmptyGroups[gIdx];
          if (doc.y + opts.fontSize + 4 > getBottomLimit()) {
            doc.addPage();
          }

          for (let i = 0; i < group.length; i++) {
            const span = group[i];
            const isFirst = i === 0;
            const isLast = i === group.length - 1;
            const fontName = pickFont(span);
            const fontSize = span.mono
              ? Math.max(8, opts.fontSize - 1)
              : opts.fontSize;
            const fillColor = span.link
              ? COLORS.link
              : span.strike
                ? COLORS.muted
                : span.mono
                  ? COLORS.inlineCode
                  : opts.defaultColor;

            doc.font(fontName).fontSize(fontSize).fillColor(fillColor);

            // Explicitly set `link: null` when absent because PDFKit persists
            // options across `continued: true` segments if `undefined` is passed.
            const textOpts: PDFKit.Mixins.TextOptions = {
              width: opts.width,
              lineGap: opts.lineGap ?? 3.5,
              align: opts.align ?? "left",
              continued: !isLast,
              underline: Boolean(span.link),
              strike: span.strike,
              link: (span.link ?? null) as unknown as string,
            };

            if (isFirst) {
              doc.text(span.text, opts.x, doc.y, textOpts);
            } else {
              doc.text(span.text, textOpts);
            }
          }

          // Subtle breathing room between explicit soft-broken lines
          if (gIdx < nonEmptyGroups.length - 1) {
            doc.y += 2;
          }
        }
      };

      // --- Document Header Banner ---
      const cleanClassroom = classroomName?.trim();
      const cleanTitle = title?.trim() || "Untitled Document";
      const showClassroomEyebrow =
        Boolean(cleanClassroom) &&
        cleanClassroom!.toLowerCase() !== cleanTitle.toLowerCase();

      const metaParts: string[] = [];
      if (createdAt) {
        const parsedDate =
          createdAt instanceof Date ? createdAt : new Date(createdAt);
        if (!Number.isNaN(parsedDate.getTime())) {
          metaParts.push(
            parsedDate.toLocaleDateString("en-US", {
              year: "numeric",
              month: "short",
              day: "numeric",
            })
          );
        }
      }
      const safeSourceUrl = sanitizeHref(sourceUrl);

      const headerPadX = 14;
      const headerPadY = 12;
      const headerInnerWidth = contentWidth - headerPadX * 2;
      const headerStartY = doc.y;

      // Pre-measure header height for a crisp background card
      let estimatedHeaderH = headerPadY * 2;
      if (showClassroomEyebrow) {
        doc.font(fonts.bold).fontSize(8.5);
        estimatedHeaderH +=
          doc.heightOfString(cleanClassroom!.toUpperCase(), {
            width: headerInnerWidth,
          }) + 4;
      }
      doc.font(fonts.bold).fontSize(19);
      estimatedHeaderH += doc.heightOfString(cleanTitle, {
        width: headerInnerWidth,
        lineGap: 3,
      });
      if (safeSourceUrl || metaParts.length > 0) {
        const metaPreview = [
          metaParts.join("  •  "),
          safeSourceUrl ? `Source: ${safeSourceUrl}` : "",
        ]
          .filter(Boolean)
          .join("   |   ");
        doc.font(fonts.regular).fontSize(8.5);
        estimatedHeaderH +=
          doc.heightOfString(metaPreview, {
            width: headerInnerWidth,
            lineGap: 2,
          }) + 6;
      }

      // Draw subtle header card + left blue accent bar
      doc
        .save()
        .roundedRect(pageLeft, headerStartY, contentWidth, estimatedHeaderH, 6)
        .fillAndStroke(COLORS.headerBg, COLORS.headerBorder)
        .restore();
      doc
        .save()
        .rect(pageLeft, headerStartY + 1, 3.5, estimatedHeaderH - 2)
        .fill(COLORS.link)
        .restore();

      doc.y = headerStartY + headerPadY;
      const headerTextX = pageLeft + headerPadX;

      if (showClassroomEyebrow) {
        doc
          .font(fonts.bold)
          .fontSize(8.5)
          .fillColor(COLORS.link)
          .text(cleanClassroom!.toUpperCase(), headerTextX, doc.y, {
            width: headerInnerWidth,
            characterSpacing: 0.6,
          });
        doc.y += 3;
      }

      doc
        .font(fonts.bold)
        .fontSize(19)
        .fillColor(COLORS.heading)
        .text(cleanTitle, headerTextX, doc.y, {
          width: headerInnerWidth,
          lineGap: 3,
        });

      if (safeSourceUrl || metaParts.length > 0) {
        doc.y += 5;
        const metaSpans: InlineSpan[] = [];
        if (metaParts.length > 0) {
          metaSpans.push({
            text: metaParts.join("  •  "),
            bold: false,
            italic: false,
            mono: false,
            strike: false,
          });
        }
        if (safeSourceUrl) {
          metaSpans.push({
            text: metaSpans.length > 0 ? "   |   Source: " : "Source: ",
            bold: false,
            italic: false,
            mono: false,
            strike: false,
          });
          metaSpans.push({
            text: safeSourceUrl,
            bold: false,
            italic: false,
            mono: false,
            strike: false,
            link: safeSourceUrl,
          });
        }
        renderInlineSpans(metaSpans, {
          x: headerTextX,
          width: headerInnerWidth,
          fontSize: 8.5,
          defaultColor: COLORS.muted,
          lineGap: 2,
        });
      }

      doc.y = Math.max(doc.y + headerPadY, headerStartY + estimatedHeaderH) + 14;

      // --- Code Block Renderer ---
      const renderCodeBlock = (
        codeText: string,
        indentX: number,
        availWidth: number
      ) => {
        const lines = codeText.replace(/\r\n/g, "\n").split("\n");
        const fontSize = 8.5;
        const lineHeight = 12.5;
        const padX = 10;
        const padY = 8;
        const innerWidth = Math.max(80, availWidth - padX * 2);

        let lineIdx = 0;
        while (lineIdx < lines.length) {
          const remaining = getBottomLimit() - doc.y - padY * 2;
          if (remaining < lineHeight * 2) {
            doc.addPage();
          }

          const chunkLines: string[] = [];
          let measuredHeight = 0;
          const maxChunkHeight = getBottomLimit() - doc.y - padY * 2;

          doc.font(fonts.mono).fontSize(fontSize);

          while (lineIdx < lines.length) {
            const lineStr = lines[lineIdx] || " ";
            const h = Math.max(
              lineHeight,
              doc.heightOfString(lineStr, { width: innerWidth, lineGap: 2 })
            );
            if (chunkLines.length > 0 && measuredHeight + h > maxChunkHeight) {
              break;
            }
            chunkLines.push(lines[lineIdx]);
            measuredHeight += h;
            lineIdx++;
          }

          const boxTop = doc.y;
          const boxHeight = measuredHeight + padY * 2;

          doc
            .save()
            .roundedRect(indentX, boxTop, availWidth, boxHeight, 4)
            .fillAndStroke(COLORS.codeBg, COLORS.codeBorder)
            .restore();

          let cursorY = boxTop + padY;
          doc.font(fonts.mono).fontSize(fontSize).fillColor(COLORS.codeText);
          for (const cl of chunkLines) {
            const safeLine = cl.length > 0 ? cl : " ";
            doc.text(safeLine, indentX + padX, cursorY, {
              width: innerWidth,
              lineGap: 2,
            });
            cursorY = doc.y;
          }

          doc.y = Math.max(boxTop + boxHeight, cursorY + padY) + 10;
          if (lineIdx < lines.length) {
            doc.addPage();
          }
        }
      };

      // --- Table Renderer (proportional columns + accurate row height) ---
      const renderTable = (
        table: Tokens.Table,
        indentX: number,
        availWidth: number
      ) => {
        const colCount = Math.max(table.header.length, 1);
        const fontSize = colCount >= 6 ? 8 : 9;
        const cellPadX = colCount >= 6 ? 4 : 6;
        const cellPadY = 5;

        // Compute proportional column widths from header & sampled rows
        const colWeights = new Array<number>(colCount).fill(10);
        for (let c = 0; c < colCount; c++) {
          const headerLen = getInlinePlainText(table.header[c]?.tokens).length;
          colWeights[c] = Math.max(colWeights[c], Math.min(headerLen, 36));
          const sampleRows = table.rows.slice(0, 12);
          for (const row of sampleRows) {
            const cellLen = getInlinePlainText(row[c]?.tokens).length;
            colWeights[c] = Math.max(colWeights[c], Math.min(cellLen, 42));
          }
        }
        const totalWeight = colWeights.reduce((a, b) => a + b, 0) || colCount;
        const minColW = Math.min(48, availWidth / colCount);
        const rawWidths = colWeights.map((w) =>
          Math.max(minColW, (w / totalWeight) * availWidth)
        );
        const rawSum = rawWidths.reduce((a, b) => a + b, 0);
        const colWidths = rawWidths.map((w) => (w / rawSum) * availWidth);

        const colOffsets: number[] = [];
        let accX = indentX;
        for (let c = 0; c < colCount; c++) {
          colOffsets.push(accX);
          accX += colWidths[c];
        }

        const measureRow = (
          cells: Tokens.TableCell[],
          isHeader: boolean
        ): number => {
          // Measure with Bold font as an upper bound so bold inline spans never overflow
          doc.font(fonts.bold).fontSize(fontSize);
          let maxH = fontSize + cellPadY * 2 + 4;
          for (let c = 0; c < colCount; c++) {
            const text = getInlinePlainText(cells[c]?.tokens) || " ";
            const innerW = Math.max(16, colWidths[c] - cellPadX * 2);
            const h = doc.heightOfString(text, {
              width: innerW,
              lineGap: 2.5,
            });
            const needed = h + cellPadY * 2 + (isHeader ? 2 : 3);
            if (needed > maxH) maxH = needed;
          }
          // Cap single cell height cleanly to fit on one page
          const maxAllowed = getBottomLimit() - doc.page.margins.top - 24;
          return Math.min(maxH, maxAllowed);
        };

        const drawRow = (
          cells: Tokens.TableCell[],
          rowHeight: number,
          isHeader: boolean,
          rowIdx: number
        ) => {
          const startY = doc.y;
          const bgColor = isHeader
            ? COLORS.tableHeaderBg
            : rowIdx % 2 === 1
              ? COLORS.tableStripeBg
              : "#ffffff";

          doc
            .save()
            .rect(indentX, startY, availWidth, rowHeight)
            .fill(bgColor)
            .restore();

          let actualMaxY = startY + rowHeight;

          // Temporarily relax bottom margin slightly during cell draw since we
          // already checked page fit beforehand, preventing mid-row page splits
          const savedBottom = doc.page.margins.bottom;
          doc.page.margins.bottom = 16;

          for (let c = 0; c < colCount; c++) {
            const cellX = colOffsets[c];
            const cellW = colWidths[c];
            const cell = cells[c];
            if (cell) {
              const spans = flattenInlineTokens(cell.tokens, {
                bold: isHeader,
                italic: false,
                mono: false,
                strike: false,
                link: null,
              });
              doc.y = startY + cellPadY;
              renderInlineSpans(spans, {
                x: cellX + cellPadX,
                width: Math.max(16, cellW - cellPadX * 2),
                fontSize,
                defaultColor: isHeader ? COLORS.heading : COLORS.body,
                lineGap: 2.5,
                align:
                  table.align?.[c] === "center" || table.align?.[c] === "right"
                    ? table.align[c]!
                    : "left",
              });
              if (doc.y + cellPadY > actualMaxY) {
                actualMaxY = doc.y + cellPadY;
              }
            }
          }

          doc.page.margins.bottom = savedBottom;

          const finalH = actualMaxY - startY;
          for (let c = 0; c < colCount; c++) {
            doc
              .save()
              .rect(colOffsets[c], startY, colWidths[c], finalH)
              .lineWidth(0.5)
              .strokeColor(COLORS.tableBorder)
              .stroke()
              .restore();
          }

          doc.y = startY + finalH;
        };

        const headerHeight = measureRow(table.header, true);
        ensureSpace(headerHeight + 28);
        drawRow(table.header, headerHeight, true, 0);

        for (let r = 0; r < table.rows.length; r++) {
          const row = table.rows[r];
          const rowH = measureRow(row, false);
          if (doc.y + rowH > getBottomLimit()) {
            doc.addPage();
            drawRow(table.header, headerHeight, true, 0);
          }
          drawRow(row, rowH, false, r);
        }

        doc.y += 10;
      };

      // --- Recursive Block Renderer ---
      const renderTokens = (
        tokens: Token[],
        indentLevel = 0,
        defaultColor = COLORS.body
      ) => {
        const clampedIndent = Math.min(indentLevel, 4);
        const indentX = pageLeft + clampedIndent * 16;
        const availWidth = Math.max(140, contentWidth - clampedIndent * 16);

        for (const token of tokens) {
          switch (token.type) {
            case "space":
              break;

            case "heading": {
              const heading = token as Tokens.Heading;
              const sizes: Record<number, number> = {
                1: 15.5,
                2: 13,
                3: 11.2,
                4: 10.4,
                5: 10,
                6: 9.5,
              };
              const fontSize = sizes[heading.depth] || 10.5;
              const topGap = heading.depth === 1 ? 14 : heading.depth === 2 ? 12 : 9;

              ensureSpace(topGap + fontSize * 2.4 + 22);
              doc.y += topGap;

              const spans = flattenInlineTokens(heading.tokens, {
                bold: true,
                italic: false,
                mono: false,
                strike: false,
                link: null,
              });
              renderInlineSpans(spans, {
                x: indentX,
                width: availWidth,
                fontSize,
                defaultColor:
                  heading.depth <= 2 ? COLORS.heading : COLORS.subheading,
                lineGap: 2.5,
              });

              if (heading.depth === 1) {
                const lineY = doc.y + 3;
                doc
                  .save()
                  .moveTo(indentX, lineY)
                  .lineTo(indentX + availWidth, lineY)
                  .lineWidth(0.6)
                  .strokeColor(COLORS.divider)
                  .stroke()
                  .restore();
                doc.y = lineY + 7;
              } else {
                doc.y += 5;
              }
              break;
            }

            case "paragraph": {
              const para = token as Tokens.Paragraph;
              const spans = flattenInlineTokens(para.tokens);
              if (spans.length > 0) {
                ensureSpace(18);
                renderInlineSpans(spans, {
                  x: indentX,
                  width: availWidth,
                  fontSize: 10,
                  defaultColor,
                  lineGap: 4,
                });
                doc.y += 7;
              }
              break;
            }

            case "text": {
              const textTok = token as Tokens.Text;
              const spans = textTok.tokens
                ? flattenInlineTokens(textTok.tokens)
                : flattenInlineTokens([
                    {
                      type: "escape",
                      raw: textTok.text,
                      text: textTok.text,
                    } as Token,
                  ]);
              if (spans.length > 0) {
                ensureSpace(16);
                renderInlineSpans(spans, {
                  x: indentX,
                  width: availWidth,
                  fontSize: 10,
                  defaultColor,
                  lineGap: 3.5,
                });
                doc.y += 4;
              }
              break;
            }

            case "list": {
              const list = token as Tokens.List;
              const startNum = typeof list.start === "number" ? list.start : 1;

              // Dynamically measure widest list marker so multi-digit numbers (e.g. "198.")
              // never wrap or collide with item text
              let markerWidth = 14;
              if (list.ordered) {
                const maxNum = startNum + Math.max(list.items.length - 1, 0);
                doc.font(fonts.regular).fontSize(10);
                markerWidth = Math.max(
                  22,
                  Math.ceil(doc.widthOfString(`${maxNum}.`)) + 8
                );
              } else if (list.items.some((it) => it.task)) {
                markerWidth = 16;
              }

              list.items.forEach((item, idx) => {
                ensureSpace(18);
                const marker = item.task
                  ? item.checked
                    ? "☑"
                    : "☐"
                  : list.ordered
                    ? `${startNum + idx}.`
                    : "•";

                const startY = doc.y;

                doc
                  .font(fonts.regular)
                  .fontSize(10)
                  .fillColor(COLORS.muted)
                  .text(marker, indentX, startY, {
                    lineBreak: false,
                  });

                doc.y = startY;
                const itemX = indentX + markerWidth;
                const itemWidth = Math.max(100, availWidth - markerWidth);

                const nestedBlocks: Token[] = [];
                const inlineBlocks: Token[] = [];

                for (const child of item.tokens || []) {
                  if (
                    child.type === "list" ||
                    child.type === "code" ||
                    child.type === "blockquote" ||
                    child.type === "table"
                  ) {
                    nestedBlocks.push(child);
                  } else {
                    inlineBlocks.push(child);
                  }
                }

                if (inlineBlocks.length > 0) {
                  const combinedSpans: InlineSpan[] = [];
                  inlineBlocks.forEach((blk, bIdx) => {
                    const subTokens =
                      "tokens" in blk && Array.isArray(blk.tokens)
                        ? (blk.tokens as Token[])
                        : [blk];
                    combinedSpans.push(...flattenInlineTokens(subTokens));
                    if (bIdx < inlineBlocks.length - 1) {
                      combinedSpans.push({
                        text: "",
                        bold: false,
                        italic: false,
                        mono: false,
                        strike: false,
                        lineBreak: true,
                      });
                    }
                  });

                  renderInlineSpans(combinedSpans, {
                    x: itemX,
                    width: itemWidth,
                    fontSize: 10,
                    defaultColor,
                    lineGap: 3.5,
                  });
                  doc.y += 4;
                } else {
                  doc.y = startY + 14;
                }

                if (nestedBlocks.length > 0) {
                  renderTokens(nestedBlocks, indentLevel + 1, defaultColor);
                }
              });

              doc.y += 5;
              break;
            }

            case "blockquote": {
              const quote = token as Tokens.Blockquote;
              ensureSpace(24);
              const startPage = doc.bufferedPageRange().count - 1;
              const startY = doc.y;

              renderTokens(quote.tokens, indentLevel + 1, COLORS.quoteText);

              const endPage = doc.bufferedPageRange().count - 1;
              const endY = doc.y - 4;

              if (startPage === endPage && endY > startY) {
                doc
                  .save()
                  .moveTo(indentX + 4, startY)
                  .lineTo(indentX + 4, endY)
                  .lineWidth(2.5)
                  .strokeColor(COLORS.quoteBorder)
                  .stroke()
                  .restore();
              }
              doc.y += 4;
              break;
            }

            case "code": {
              const code = token as Tokens.Code;
              renderCodeBlock(code.text, indentX, availWidth);
              break;
            }

            case "table": {
              const table = token as Tokens.Table;
              renderTable(table, indentX, availWidth);
              break;
            }

            case "hr": {
              ensureSpace(18);
              const y = doc.y + 6;
              doc
                .save()
                .moveTo(indentX, y)
                .lineTo(indentX + availWidth, y)
                .lineWidth(0.75)
                .strokeColor(COLORS.divider)
                .stroke()
                .restore();
              doc.y = y + 10;
              break;
            }

            case "html": {
              const html = token as Tokens.HTML;
              const cleaned = decodeHtmlEntities(
                html.text.replace(/<[^>]+>/g, " ")
              )
                .replace(/\s+/g, " ")
                .trim();
              if (cleaned) {
                ensureSpace(18);
                doc
                  .font(fonts.regular)
                  .fontSize(10)
                  .fillColor(defaultColor)
                  .text(cleaned, indentX, doc.y, {
                    width: availWidth,
                    lineGap: 3.5,
                  });
                doc.y += 6;
              }
              break;
            }

            default:
              break;
          }
        }
      };

      const normalizedMarkdown = preprocessMarkdown((markdown || "").trim());
      if (!normalizedMarkdown) {
        doc
          .font(fonts.italic)
          .fontSize(10)
          .fillColor(COLORS.muted)
          .text(
            "No text content was extracted for this document.",
            pageLeft,
            doc.y,
            {
              width: contentWidth,
            }
          );
      } else {
        const tokens = marked.lexer(normalizedMarkdown, {
          gfm: true,
          breaks: false,
        });
        renderTokens(tokens, 0, COLORS.body);
      }

      // --- Stamp Footers on All Pages ---
      const pageRange = doc.bufferedPageRange();
      const totalPages = pageRange.count;
      const footerTitle =
        cleanTitle.length > 65 ? `${cleanTitle.slice(0, 62)}...` : cleanTitle;

      for (let i = 0; i < totalPages; i++) {
        doc.switchToPage(pageRange.start + i);
        const footerY = doc.page.height - 34;

        // Temporarily zero bottom margin so writing footer text below margin
        // never triggers PDFKit auto-pagination.
        const savedBottomMargin = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;

        doc
          .save()
          .moveTo(pageLeft, footerY - 7)
          .lineTo(pageRight, footerY - 7)
          .lineWidth(0.5)
          .strokeColor(COLORS.divider)
          .stroke()
          .restore();

        doc
          .font(fonts.regular)
          .fontSize(8)
          .fillColor(COLORS.muted)
          .text(footerTitle, pageLeft, footerY, {
            width: contentWidth * 0.72,
            lineBreak: false,
          });

        doc
          .font(fonts.regular)
          .fontSize(8)
          .fillColor(COLORS.muted)
          .text(`Page ${i + 1} of ${totalPages}`, pageLeft, footerY, {
            width: contentWidth,
            align: "right",
            lineBreak: false,
          });

        doc.page.margins.bottom = savedBottomMargin;
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
