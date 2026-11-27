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
  body: "#1e293b",
  muted: "#64748b",
  link: "#2563eb",
  codeText: "#0f172a",
  codeBg: "#f1f5f9",
  codeBorder: "#cbd5e1",
  quoteBorder: "#3b82f6",
  quoteText: "#475569",
  tableHeaderBg: "#e2e8f0",
  tableStripeBg: "#f8fafc",
  tableBorder: "#cbd5e1",
  divider: "#cbd5e1",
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
          spans.push({
            text: decodeHtmlEntities(textToken.text),
            ...state,
          });
        }
        break;
      }
      case "escape": {
        const esc = token as Tokens.Escape;
        spans.push({ text: decodeHtmlEntities(esc.text), ...state });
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
        spans.push(
          ...flattenInlineTokens(del.tokens, { ...state, strike: true })
        );
        break;
      }
      case "codespan": {
        const code = token as Tokens.Codespan;
        spans.push({
          text: decodeHtmlEntities(code.text),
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
            : [{ type: "text", raw: link.text || link.href, text: link.text || link.href } as Token];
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
        const label = img.text?.trim() ? `[Image: ${img.text.trim()}]` : "[Image]";
        const safeHref = sanitizeHref(img.href);
        spans.push({
          text: label,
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
        const stripped = decodeHtmlEntities(
          htmlToken.text.replace(/<[^>]+>/g, " ")
        ).replace(/\s+/g, " ");
        if (stripped.trim()) {
          spans.push({ text: stripped, ...state });
        }
        break;
      }
      default: {
        const rawText = (token as { text?: string; raw?: string }).text;
        if (rawText) {
          spans.push({ text: decodeHtmlEntities(rawText), ...state });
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
        margins: { top: 56, bottom: 60, left: 54, right: 54 },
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

    const renderInlineSpans = (
      spans: InlineSpan[],
      opts: {
        x: number;
        width: number;
        fontSize: number;
        defaultColor: string;
        lineGap?: number;
        align?: "left" | "center" | "right" | "justify";
      }
    ) => {
      if (spans.length === 0) return;

      // Split into explicit lineBreak groups so PDFKit continued chains terminate cleanly
      const groups: InlineSpan[][] = [[]];
      for (const span of spans) {
        if (span.lineBreak) {
          groups.push([]);
        } else if (span.text.length > 0) {
          groups[groups.length - 1].push(span);
        }
      }

      for (const group of groups) {
        if (group.length === 0) {
          doc.moveDown(0.4);
          continue;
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
              : opts.defaultColor;

          doc.font(fontName).fontSize(fontSize).fillColor(fillColor);

          // IMPORTANT: PDFKit persists `link` across `continued: true` segments
          // unless explicitly reset to `null` (passing `undefined` leaves the old link active).
          const textOpts: PDFKit.Mixins.TextOptions = {
            width: opts.width,
            lineGap: opts.lineGap ?? 3,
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
      }
    };

    // --- Header Block ---
    const cleanClassroom = classroomName?.trim();
    const cleanTitle = title?.trim() || "Untitled Document";

    if (cleanClassroom && cleanClassroom.toLowerCase() !== cleanTitle.toLowerCase()) {
      doc
        .font(fonts.bold)
        .fontSize(9)
        .fillColor(COLORS.link)
        .text(cleanClassroom.toUpperCase(), pageLeft, doc.y, {
          width: contentWidth,
          characterSpacing: 0.6,
        });
      doc.moveDown(0.25);
    }

    doc
      .font(fonts.bold)
      .fontSize(20)
      .fillColor(COLORS.heading)
      .text(cleanTitle, pageLeft, doc.y, {
        width: contentWidth,
        lineGap: 3,
      });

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
    if (safeSourceUrl || metaParts.length > 0) {
      doc.moveDown(0.3);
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
        if (metaSpans.length > 0) {
          metaSpans.push({
            text: "   |   Source: ",
            bold: false,
            italic: false,
            mono: false,
            strike: false,
          });
        } else {
          metaSpans.push({
            text: "Source: ",
            bold: false,
            italic: false,
            mono: false,
            strike: false,
          });
        }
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
        x: pageLeft,
        width: contentWidth,
        fontSize: 8.5,
        defaultColor: COLORS.muted,
        lineGap: 2,
      });
    }

    doc.moveDown(0.5);
    const ruleY = doc.y;
    doc
      .save()
      .moveTo(pageLeft, ruleY)
      .lineTo(pageRight, ruleY)
      .lineWidth(1.2)
      .strokeColor(COLORS.link)
      .stroke()
      .restore();
    doc.y = ruleY + 14;

    // --- Block Renderer ---
    const renderCodeBlock = (codeText: string, indentX: number, availWidth: number) => {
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

        doc.y = boxTop + boxHeight + 8;
        if (lineIdx < lines.length) {
          doc.addPage();
        }
      }
    };

    const renderTable = (table: Tokens.Table, indentX: number, availWidth: number) => {
      const colCount = Math.max(table.header.length, 1);
      const colWidth = availWidth / colCount;
      const cellPadX = 6;
      const cellPadY = 5;
      const fontSize = 9;

      const measureRow = (cells: Tokens.TableCell[], isHeader: boolean): number => {
        doc.font(isHeader ? fonts.bold : fonts.regular).fontSize(fontSize);
        let maxH = 16;
        for (let c = 0; c < colCount; c++) {
          const text = getInlinePlainText(cells[c]?.tokens) || " ";
          const h = doc.heightOfString(text, {
            width: Math.max(20, colWidth - cellPadX * 2),
            lineGap: 2,
          });
          if (h + cellPadY * 2 > maxH) maxH = h + cellPadY * 2;
        }
        return maxH;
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

        for (let c = 0; c < colCount; c++) {
          const cellX = indentX + c * colWidth;
          doc
            .save()
            .rect(cellX, startY, colWidth, rowHeight)
            .lineWidth(0.5)
            .strokeColor(COLORS.tableBorder)
            .stroke()
            .restore();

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
              width: Math.max(20, colWidth - cellPadX * 2),
              fontSize,
              defaultColor: isHeader ? COLORS.heading : COLORS.body,
              lineGap: 2,
              align:
                table.align?.[c] === "center" || table.align?.[c] === "right"
                  ? table.align[c]!
                  : "left",
            });
          }
        }

        doc.y = startY + rowHeight;
      };

      const headerHeight = measureRow(table.header, true);
      ensureSpace(headerHeight + 24);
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

      doc.moveDown(0.6);
    };

    const renderTokens = (
      tokens: Token[],
      indentLevel = 0,
      defaultColor = COLORS.body
    ) => {
      const indentX = pageLeft + indentLevel * 16;
      const availWidth = Math.max(120, contentWidth - indentLevel * 16);

      for (const token of tokens) {
        switch (token.type) {
          case "space":
            break;

          case "heading": {
            const heading = token as Tokens.Heading;
            const sizes: Record<number, number> = {
              1: 16.5,
              2: 14,
              3: 12,
              4: 11,
              5: 10.5,
              6: 10,
            };
            const fontSize = sizes[heading.depth] || 11;
            ensureSpace(fontSize * 2.5 + 16);
            doc.moveDown(heading.depth <= 2 ? 0.55 : 0.35);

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
              defaultColor: COLORS.heading,
              lineGap: 2.5,
            });
            doc.moveDown(0.35);
            break;
          }

          case "paragraph": {
            const para = token as Tokens.Paragraph;
            const spans = flattenInlineTokens(para.tokens);
            if (spans.length > 0) {
              ensureSpace(20);
              renderInlineSpans(spans, {
                x: indentX,
                width: availWidth,
                fontSize: 10,
                defaultColor,
                lineGap: 3.5,
              });
              doc.moveDown(0.5);
            }
            break;
          }

          case "text": {
            const textTok = token as Tokens.Text;
            const spans = textTok.tokens
              ? flattenInlineTokens(textTok.tokens)
              : [
                  {
                    text: decodeHtmlEntities(textTok.text),
                    bold: false,
                    italic: false,
                    mono: false,
                    strike: false,
                  },
                ];
            if (spans.length > 0) {
              ensureSpace(16);
              renderInlineSpans(spans, {
                x: indentX,
                width: availWidth,
                fontSize: 10,
                defaultColor,
                lineGap: 3,
              });
              doc.moveDown(0.25);
            }
            break;
          }

          case "list": {
            const list = token as Tokens.List;
            const startNum = typeof list.start === "number" ? list.start : 1;

            list.items.forEach((item, idx) => {
              ensureSpace(18);
              const marker = item.task
                ? item.checked
                  ? "☑"
                  : "☐"
                : list.ordered
                  ? `${startNum + idx}.`
                  : "•";

              const markerWidth = list.ordered ? 22 : 14;
              const startY = doc.y;

              doc
                .font(fonts.regular)
                .fontSize(10)
                .fillColor(COLORS.muted)
                .text(marker, indentX, startY, {
                  width: markerWidth,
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
                  lineGap: 3,
                });
                doc.moveDown(0.22);
              }

              if (nestedBlocks.length > 0) {
                renderTokens(nestedBlocks, indentLevel + 1, defaultColor);
              }
            });

            doc.moveDown(0.35);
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
            doc.moveDown(0.25);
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
            ensureSpace(16);
            doc.moveDown(0.3);
            const y = doc.y;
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
                  lineGap: 3,
                });
              doc.moveDown(0.4);
            }
            break;
          }

          default:
            break;
        }
      }
    };

    const normalizedMarkdown = (markdown || "").trim();
    if (!normalizedMarkdown) {
      doc
        .font(fonts.italic)
        .fontSize(10)
        .fillColor(COLORS.muted)
        .text("No text content was extracted for this document.", pageLeft, doc.y, {
          width: contentWidth,
        });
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
        .moveTo(pageLeft, footerY - 6)
        .lineTo(pageRight, footerY - 6)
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
