import axios from "axios";
import * as cheerio from "cheerio";

const JINA_READER_BASE = "https://r.jina.ai/";
const JINA_TIMEOUT_MS = 120_000;
const DIRECT_TIMEOUT_MS = 30_000;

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

async function scrapeViaJina(url: string): Promise<string> {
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
    data?: { content?: string };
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

  return content;
}

async function scrapeViaDirect(url: string): Promise<string> {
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

  $("script, style").remove();
  $("br").replaceWith("\n");

  let textContent = "";
  const seenText = new Set<string>();

  $("body")
    .children()
    .each((_, elem) => {
      const $elem = $(elem);

      if ("tagName" in elem && elem.tagName) {
        const processElement = ($el: cheerio.Cheerio<any>) => {
          const ownText = $el
            .contents()
            .filter((_, node) => node.type === "text")
            .text()
            .trim();

          if (ownText && !seenText.has(ownText)) {
            seenText.add(ownText);
            textContent += ownText + "\n";

            const firstChild = $el.get(0);
            if (firstChild && "tagName" in firstChild && firstChild.tagName) {
              if (
                ["p", "h1", "h2", "h3", "h4", "h5", "h6"].includes(
                  firstChild.tagName.toLowerCase()
                )
              ) {
                textContent += "\n";
              }
            }
          }

          $el.children().each((_, child) => {
            processElement($(child));
          });
        };

        processElement($elem);
      }
    });

  textContent = textContent.replace(/\n{3,}/g, "\n\n").trim();

  if (!textContent) {
    throw new Error(`No extractable text found at "${url}"`);
  }

  return textContent;
}

export async function scrapeWebpage(url: string): Promise<string> {
  const jinaKey = process.env.JINA_AI?.trim();

  if (jinaKey) {
    try {
      const content = await scrapeViaJina(url);
      console.log(
        `[scrapeWebpage] Fetched via Jina Reader (${content.length} chars)`
      );
      return content;
    } catch (error) {
      console.warn(
        "[scrapeWebpage] Jina Reader failed, falling back to direct fetch:",
        error instanceof Error ? error.message : error
      );
    }
  }

  try {
    const content = await scrapeViaDirect(url);
    console.log(
      `[scrapeWebpage] Fetched via direct scrape (${content.length} chars)`
    );
    return content;
  } catch (error) {
    throw formatAxiosFetchError(url, error);
  }
}