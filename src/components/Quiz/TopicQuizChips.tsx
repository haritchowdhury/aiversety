"use client";

import { Game } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { PendingLink } from "@/components/PendingLink";

export function getGamesForTopic(
  games: Game[] | undefined,
  topic: string
): Game[] {
  return (games ?? [])
    .filter((g) => g.topic === topic)
    .sort(
      (a, b) =>
        new Date(a.timeStarted).getTime() - new Date(b.timeStarted).getTime()
    );
}

type TopicQuizChipsProps = {
  topics: string[];
  games?: Game[];
  onSelectTopic: (topic: string) => void;
  label?: string;
};

export function TopicQuizChips({
  topics,
  games,
  onSelectTopic,
  label = "Suggested Topics:",
}: TopicQuizChipsProps) {
  return (
    <div className="flex flex-col gap-2 p-1 w-full">
      <p className="text-xs text-gray-500 font-medium">{label}</p>
      <div className="flex flex-col gap-2">
        {topics.map((topic, idx) => {
          if (!topic) return null;
          const attempts = getGamesForTopic(games, topic);
          return (
            <div
              key={`${topic}-${idx}`}
              className="flex flex-wrap items-center gap-1.5"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-xs h-7 px-2 bg-gray-200 text-gray-800 hover:bg-gray-300 border-gray-300"
                onClick={() => onSelectTopic(topic)}
              >
                {topic}
              </Button>
              {attempts.map((game, attemptIndex) => (
                <PendingLink
                  key={game.id}
                  href={`/statistics/${game.id}`}
                  loadingLabel={`Quiz ${attemptIndex + 1}`}
                  className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-gray-400 bg-white px-1.5 text-xs font-medium text-gray-700 hover:bg-blue-100 hover:border-blue-400 hover:text-blue-800 transition-colors"
                >
                  {attemptIndex + 1}
                </PendingLink>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}