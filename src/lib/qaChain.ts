import { ChatPromptTemplate } from "@langchain/core/prompts";
import { ChatGroq } from "@langchain/groq";
import { z } from "zod";
import { Message } from "@/lib/redisChat";
import { GROQ_MODEL } from "@/lib/groq";
import { resolveHighlightRanges } from "@/lib/highlightMatcher";
import type { ReferenceChunk, RetrievedChunk } from "@/types/chat";

export type QaChainResult = {
  response: { content: string };
  citedSources: string[];
  references: ReferenceChunk[];
};

const LlmReferenceItemSchema = z.object({
  chunk_id: z.string(),
  highlights: z
    .preprocess(
      (val) =>
        typeof val === "string"
          ? [val]
          : Array.isArray(val)
            ? val.filter((item): item is string => typeof item === "string")
            : [],
      z.array(z.string())
    )
    .default([]),
});

const LlmResponseSchema = z.object({
  answer: z.string(),
  references: z
    .preprocess(
      (val) => (Array.isArray(val) ? val : []),
      z.array(z.unknown())
    )
    .default([])
    .transform((items) =>
      items
        .map((item) => LlmReferenceItemSchema.safeParse(item))
        .filter(
          (
            result
          ): result is z.SafeParseSuccess<
            z.infer<typeof LlmReferenceItemSchema>
          > => result.success
        )
        .map((result) => result.data)
    ),
});

function extractResponseText(res: unknown): string {
  if (typeof res === "string") {
    return res;
  }
  if (res && typeof res === "object") {
    const record = res as { content?: unknown; text?: unknown };
    if (typeof record.content === "string") {
      return record.content;
    }
    if (Array.isArray(record.content)) {
      return record.content
        .map((part) => {
          if (typeof part === "string") return part;
          if (
            part &&
            typeof part === "object" &&
            "text" in part &&
            typeof (part as { text?: unknown }).text === "string"
          ) {
            return (part as { text: string }).text;
          }
          return "";
        })
        .join("");
    }
    if (typeof record.text === "string") {
      return record.text;
    }
  }
  return String(res ?? "");
}

function parseLlmJson(rawText: string): unknown | null {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return null;
  }

  // Strip optional markdown code fences (```json ... ``` or ``` ... ```)
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const withoutFences = fenceMatch ? fenceMatch[1].trim() : trimmed;

  // Try direct JSON.parse first
  try {
    return JSON.parse(withoutFences);
  } catch {
    // Fall through to outermost brace extraction
  }

  // Fallback: extract outermost { ... }
  const firstBrace = withoutFences.indexOf("{");
  const lastBrace = withoutFences.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = withoutFences.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(candidate);
    } catch {
      return null;
    }
  }

  return null;
}

function normalizeChunkId(chunkId: string): string {
  return chunkId.trim().replace(/^\[|\]$/g, "").trim().toUpperCase();
}

/**
 * Chat completion function using langchain with conversational memory,
 * structured citation tracking, and verbatim highlight extraction.
 * @param system_prompt - System prompt
 * @param user_prompt - User query
 * @param retrievedChunks - Retrieved vector chunks with metadata and chunkIds
 * @param chatHistory - Previous conversation messages (optional)
 * @param model - LLM model
 * @param temperature - Model temperature
 * @returns Object containing the response, cited sources, and all retrieved reference chunks with highlights
 */
export async function qaChain(
  system_prompt: string,
  user_prompt: string | string[],
  retrievedChunks: RetrievedChunk[],
  chatHistory: Message[] = [],
  model: string = GROQ_MODEL,
  temperature: number = 0.3
): Promise<QaChainResult> {
  // Defines the LLM (non-streaming since chain.invoke is used)
  const groq = new ChatGroq({
    model: model,
    temperature: temperature,
    streaming: false,
  });

  // Build conversation history string using ONLY role and content (never references)
  let conversationContext = "";
  if (chatHistory.length > 0) {
    conversationContext = "\n\nPrevious conversation:\n";
    chatHistory.forEach((msg) => {
      const role = msg.role === "user" ? "User" : "Assistant";
      conversationContext += `${role}: ${msg.content}\n`;
    });
    conversationContext += "\n";
  }

  // Build structured document context from retrieved chunks
  const documentContext =
    retrievedChunks.length > 0
      ? retrievedChunks
          .map(
            (chunk) =>
              `[${chunk.chunkId}] (Source: ${chunk.source})\n${chunk.content}`
          )
          .join("\n\n")
      : "No document chunks were retrieved for this query.";

  // Context prompt restricting assistant to retrieved PDF chunks and conversation history
  const context_prompt = `You are an expert assistant who has access to the following document excerpts.
You can go through large chunks of text and provide the exact information
the user is asking for. If the answer isn't available, politely inform the user.
Pay close attention to detail and don't provide dubious information that may not be
present in the provided context.
Vary your responses and avoid starting answers with the same phrasing repeatedly.
Make each response natural and engaging.${conversationContext}
Here are the retrieved document chunks:
${documentContext}`;

  // Format instructions for structured JSON response with chunk citations and verbatim highlights
  const citationInstructions = `
${system_prompt}

CRITICAL: You MUST respond with a valid JSON object in this EXACT format:
{
  "answer": "Your detailed markdown answer here",
  "references": [
    {
      "chunk_id": "CHUNK_1",
      "highlights": [
        "exact verbatim quote copied word-for-word from CHUNK_1"
      ]
    }
  ]
}

Rules:
1. The "answer" field contains your complete markdown response to the user.
2. Only include chunks in "references" that directly contributed to your answer.
3. For each cited chunk, include 1-4 short, exact verbatim quotes (sentences or clauses copied word-for-word from that chunk) in "highlights".
4. Use the exact CHUNK_X identifiers shown above (e.g., "CHUNK_1", "CHUNK_2").
5. If no chunks were used, return "references": [].
6. Return ONLY valid JSON with no markdown code fences or extra text before or after.`;

  // Prompt Template — passing context_prompt and format_instructions via .partial()
  // ensures curly braces inside PDF chunks or JSON examples are never parsed as template variables.
  const prompt = ChatPromptTemplate.fromTemplate(
    "{context_prompt}\n\nAnswer the user query strictly based on the context prompt and previous conversation (if any).\n{format_instructions}\n{query}"
  );

  const partialedPrompt = await prompt.partial({
    context_prompt: context_prompt,
    format_instructions: citationInstructions,
  });

  const normalizedQuery = Array.isArray(user_prompt)
    ? user_prompt.join("\n")
    : user_prompt;

  // Chain execution — let actual LLM/network errors propagate cleanly
  const chain = partialedPrompt.pipe(groq);
  const res = await chain.invoke({ query: normalizedQuery });

  const responseText = extractResponseText(res);
  let cleanAnswer = responseText;
  const citedQuotesByChunkId = new Map<string, string[]>();

  const rawParsed = parseLlmJson(responseText);
  if (rawParsed !== null) {
    const validated = LlmResponseSchema.safeParse(rawParsed);
    if (validated.success) {
      cleanAnswer =
        validated.data.answer.trim().length > 0
          ? validated.data.answer
          : responseText;

      for (const ref of validated.data.references) {
        const normalizedId = normalizeChunkId(ref.chunk_id);
        if (!normalizedId) continue;

        const existingQuotes = citedQuotesByChunkId.get(normalizedId) ?? [];
        const nextQuotes = ref.highlights
          .map((quote) => quote.trim())
          .filter((quote) => quote.length > 0);
        citedQuotesByChunkId.set(normalizedId, [
          ...existingQuotes,
          ...nextQuotes,
        ]);
      }
    } else {
      console.error(
        "LLM JSON response failed schema validation:",
        validated.error.errors
      );
    }
  } else {
    console.error("Failed to parse JSON response from LLM.");
  }

  // Compile all retrieved chunks, attaching highlight ranges for cited chunks
  const references: ReferenceChunk[] = retrievedChunks.map((chunk) => {
    const normalizedId = normalizeChunkId(chunk.chunkId);
    const isCited = citedQuotesByChunkId.has(normalizedId);
    const rawQuotes = citedQuotesByChunkId.get(normalizedId) ?? [];
    const highlights = isCited
      ? resolveHighlightRanges(chunk.content, rawQuotes)
      : [];

    return {
      ...chunk,
      isCited,
      highlights,
    };
  });

  // Derive deduplicated cited sources from cited chunks
  const citedSources = Array.from(
    new Set(
      references
        .filter((chunk) => chunk.isCited)
        .map((chunk) => chunk.source)
        .filter((source) => Boolean(source))
    )
  );

  return {
    response: { content: cleanAnswer },
    citedSources,
    references,
  };
}
