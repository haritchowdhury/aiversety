export type HighlightRange = {
  start: number;
  end: number;
  quote: string;
};

export type RetrievedChunk = {
  chunkId: string;
  vectorId?: string;
  source: string;
  fileName?: string;
  pageNumber?: number;
  score?: number;
  content: string;
};

export type ReferenceChunk = RetrievedChunk & {
  isCited: boolean;
  highlights: HighlightRange[];
};

export type ChatMessage = {
  id?: string;
  role: "user" | "assistant";
  content: string;
  timestamp?: number;
  sources: string[];
  references?: ReferenceChunk[];
};
