import axios from "axios";
import * as cheerio from "cheerio";
import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";
import { sanitizeHref } from "@/lib/document-utils";

const JINA_READER_BASE = "https://r.jina.ai/";
const JINA_TIMEOUT_MS = 120_000;
const DIRECT_TIMEOUT_MS = 30_000;

export interface ScrapedWebpageResult {
  title?: string;
  markdown: string;
  plainText: string;
}

function formatAxiosFetchError(url: string, error: unknown): Error {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 403) {
      return new Error(
        `Access denied (403): The website "${url}" is blocking automated access. Try a different URL or check if the site allows scraping.`
      );
    }
    if (error.response?.status === 404) {
      return new Error(`Page not found (404): The URL "${url}" does not exist.`);
    }
    if (error.response?.status) {
      return new Error(
        `Failed to fetch URL (${error.response.status}): ${error.message}`
      );
    }
    if (error.code === "ENOTFOUND") {
      return new Error(`Invalid URL or DNS error: Cannot reach "${url}"`);
    }
    if (error.code === "ETIMEDOUT") {
      return new Error(
        `Timeout: The website "${url}" took too long to respond.`
      );
    }
  }

  return new Error(
    `Failed to scrape webpage: ${error instanceof Error ? error.message : "Unknown error"}`
  );
}

function resolveAbsoluteUrl(href: string, baseUrl: string): string | null {
  try {
    const resolved = new URL(href, baseUrl).toString();
    return sanitizeHref(resolved);
  } catch {
    return null;
  }
}

function createTurndownService(): TurndownService {
  const turndown = new TurndownService({
    headingStyle: "atx",
    hr: "---",
    bulletListMarker: "-",
    codeBlockStyle: "fenced",
    emDelimiter: "*",
    strongDelimiter: "**",
    linkStyle: "inlined",
  });

  turndown.use(gfm);

  // Drop empty/non-semantic images while preserving meaningful alt text
  turndown.addRule("cleanImages", {
    filter: "img",
    replacement: (_content, node) => {
      const alt = (node as HTMLElement).getAttribute?.("alt")?.trim() || "";
      return alt ? `[Image: ${alt}]` : "";
    },
  });

  // Ensure links always preserve href cleanly even when nested elements exist
  turndown.addRule("cleanLinks", {
    filter: (node) =>
      node.nodeName === "A" && Boolean((node as HTMLElement).getAttribute?.("href")),
    replacement: (content, node) => {
      const href = (node as HTMLElement).getAttribute?.("href")?.trim();
      const safeHref = sanitizeHref(href);
      const cleanLabel = content.replace(/\s+/g, " ").trim();
      if (!safeHref) return cleanLabel;
      if (!cleanLabel) return `[${safeHref}](${safeHref})`;
      return `[${cleanLabel}](${safeHref})`;
    },
  });

  return turndown;
}

function markdownToPlainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, (block) =>
      block.replace(/^```[^\n]*\n?/, "").replace(/\n?```$/, "")
    )
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/^[#>*\-\s]+/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function scrapeViaJina(url: string): Promise<ScrapedWebpageResult> {
  const apiKey = process.env.JINA_AI?.trim();
  if (!apiKey) {
    throw new Error("JINA_AI is not configured");
  }

  const response = await axios.get(`${JINA_READER_BASE}${url}`, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    },
    timeout: JINA_TIMEOUT_MS,
    maxRedirects: 5,
    validateStatus: () => true,
  });

  if (response.status !== 200) {
    throw new Error(
      `Jina Reader failed (${response.status}): ${
        typeof response.data === "string"
          ? response.data.slice(0, 200)
          : JSON.stringify(response.data).slice(0, 200)
      }`
    );
  }

  const body = response.data as {
    code?: number;
    message?: string;
    data?: { title?: string; content?: string };
  };

  if (body?.code !== undefined && body.code !== 200) {
    throw new Error(
      `Jina Reader failed (${body.code}): ${body.message ?? "Unknown error"}`
    );
  }

  const content = body?.data?.content?.trim();
  if (!content) {
    throw new Error("Jina Reader returned empty content");
  }

  const title = body?.data?.title?.replace(/\s+/g, " ").trim() || undefined;
  const markdown = content.replace(/\n{3,}/g, "\n\n").trim();

  return {
    title,
    markdown,
    plainText: markdown,
  };
}

async function scrapeViaDirect(url: string): Promise<ScrapedWebpageResult> {
  const { data } = await axios.get(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      Accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.5",
      "Accept-Encoding": "gzip, deflate, br",
      DNT: "1",
      Connection: "keep-alive",
      "Upgrade-Insecure-Requests": "1",
    },
    timeout: DIRECT_TIMEOUT_MS,
    maxRedirects: 5,
  });

  const $ = cheerio.load(data);

  const pageTitle =
    $('meta[property="og:title"]').attr("content")?.trim() ||
    $("title").first().text().trim() ||
    $("h1").first().text().trim() ||
    undefined;

  // Strip non-content boilerplate elements
  $(
    "script, style, noscript, iframe, svg, template, form, button, input, select, textarea"
  ).remove();

  // Resolve all relative anchor URLs against the scraped page URL
  $("a[href]").each((_, elem) => {
    const $a = $(elem);
    const rawHref = $a.attr("href");
    if (!rawHref) return;
    const resolved = resolveAbsoluteUrl(rawHref, url);
    if (resolved) {
      $a.attr("href", resolved);
    } else {
      $a.removeAttr("href");
    }
  });

  // Prefer semantic main/article container when substantial; fall back to body
  const primaryContainer = $("article, main, [role='main']").first();
  const usePrimary =
    primaryContainer.length > 0 && primaryContainer.text().trim().length >= 200;
  const rootHtml = usePrimary ? primaryContainer.html() : $("body").html();

  const turndown = createTurndownService();
  let markdown = rootHtml ? turndown.turndown(rootHtml) : "";
  markdown = markdown.replace(/\n{3,}/g, "\n\n").trim();

  if (!markdown) {
    throw new Error(`No extractable text found at "${url}"`);
  }

  return {
    title: pageTitle?.replace(/\s+/g, " ").trim() || undefined,
    markdown,
    plainText: markdownToPlainText(markdown) || markdown,
  };
}

/**
 * Scrape a webpage into formatted Markdown (with hyperlinks & structure) plus plain text.
 */
export async function scrapeWebpageRich(
  url: string
): Promise<ScrapedWebpageResult> {
  const jinaKey = process.env.JINA_AI?.trim();

  if (jinaKey) {
    try {
      const result = await scrapeViaJina(url);
      console.log(
        `[scrapeWebpageRich] Fetched via Jina Reader (${result.markdown.length} chars)`
      );
      return result;
    } catch (error) {
      console.warn(
        "[scrapeWebpageRich] Jina Reader failed, falling back to direct fetch:",
        error instanceof Error ? error.message : error
      );
    }
  }

  try {
    const result = await scrapeViaDirect(url);
    console.log(
      `[scrapeWebpageRich] Fetched via direct scrape (${result.markdown.length} chars)`
    );
    return result;
  } catch (error) {
    throw formatAxiosFetchError(url, error);
  }
}

/**
 * Legacy helper returning the scraped text string directly.
 */
export async function scrapeWebpage(url: string): Promise<string> {
  const result = await scrapeWebpageRich(url);
  return result.markdown;
}
