export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

import { NextResponse, NextRequest } from "next/server";
import { Redis } from "@upstash/redis";
import getUserSession from "@/lib/user.server";
import type { ChatMessage } from "@/types/chat";

// Initialize Upstash Redis client
const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL as string,
  token: process.env.UPSTASH_REDIS_REST_TOKEN as string,
});

function parseRawMessage(msg: unknown): ChatMessage | null {
  try {
    const parsed =
      typeof msg === "string"
        ? JSON.parse(msg)
        : typeof msg === "object" && msg !== null
          ? msg
          : null;

    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    const message = parsed as ChatMessage;
    return {
      ...message,
      sources: Array.isArray(message.sources) ? message.sources : [],
    };
  } catch (error) {
    console.error("Failed to parse chat history message:", error);
    return null;
  }
}

/**
 * API endpoint to get chat history
 * Supports both legacy ragChat and direct Redis approaches
 */
export async function GET(request: NextRequest) {
  try {
    // Authenticate the user
    const userSession = await getUserSession();
    if (!userSession) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 403 }
      );
    }

    // Extract query parameters
    const { searchParams } = request.nextUrl;
    const sessionId = searchParams.get("sessionId");

    // Determine which session ID to use
    const effectiveSessionId = sessionId || userSession[0];

    // Redis-based approach (new standard)
    const chatHistoryKey = `chat:history:${effectiveSessionId}`;

    // Get raw messages from Redis (newest-first order preserved for Chat.tsx)
    const redisEntries = await redis.lrange(chatHistoryKey, 0, -1);
    const rawMessages: ChatMessage[] = Array.isArray(redisEntries)
      ? redisEntries
          .map(parseRawMessage)
          .filter((msg): msg is ChatMessage => msg !== null)
      : [];

    return NextResponse.json({
      rawMessages,
      source: "redis",
    });
  } catch (error) {
    console.error("Error fetching chat history:", error);
    return NextResponse.json(
      { error: "Failed to retrieve chat history" },
      { status: 500 }
    );
  }
}
