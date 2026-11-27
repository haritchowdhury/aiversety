"use client";
import { useEffect, useState, useMemo, useCallback } from "react";
import { differenceInSeconds } from "date-fns";
import {
  BarChart,
  CheckCircle2,
  ChevronRight,
  Timer,
  Trophy,
  XCircle,
} from "lucide-react";
import { cn, formatTimeDelta } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";

interface SampleQuestion {
  id: string;
  question: string;
  options: string[];
  correct: number;
}

const SAMPLE_QUESTIONS: SampleQuestion[] = [
  {
    id: "1",
    question: "What is the main function of photosynthesis in plants?",
    options: [
      "To produce oxygen for animals",
      "To convert sunlight into chemical energy",
      "To absorb water from soil",
      "To release carbon dioxide",
    ],
    correct: 1,
  },
  {
    id: "2",
    question: "Which part of the plant cell contains chlorophyll?",
    options: ["Nucleus", "Mitochondria", "Chloroplasts", "Cell wall"],
    correct: 2,
  },
  {
    id: "3",
    question: "What gas do plants absorb during photosynthesis?",
    options: ["Oxygen", "Nitrogen", "Carbon dioxide", "Hydrogen"],
    correct: 2,
  },
];

const SampleQuiz = () => {
  const [questionIndex, setQuestionIndex] = useState(0);
  const [hasEnded, setHasEnded] = useState(false);
  const [stats, setStats] = useState({
    correct_answer: 0,
    wrong_answer: 0,
  });
  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  const [gameStartTime] = useState<Date>(new Date());
  const [showResult, setShowResult] = useState(false);
  const [isClient, setIsClient] = useState(false);

  const currentQuestion = useMemo(
    () => SAMPLE_QUESTIONS[questionIndex],
    [questionIndex],
  );

  useEffect(() => {
    setIsClient(true);
    setNow(new Date());
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      if (!hasEnded && isClient) {
        setNow(new Date());
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [hasEnded, isClient]);

  const handleNext = useCallback(() => {
    if (selectedChoice === null) return;

    const isCorrect = selectedChoice === currentQuestion.correct;

    setStats((prevStats) => ({
      ...prevStats,
      correct_answer: isCorrect
        ? prevStats.correct_answer + 1
        : prevStats.correct_answer,
      wrong_answer: !isCorrect
        ? prevStats.wrong_answer + 1
        : prevStats.wrong_answer,
    }));

    setShowResult(true);

    // Show result for 1.5 seconds before moving to next question
    setTimeout(() => {
      setShowResult(false);

      if (questionIndex >= SAMPLE_QUESTIONS.length - 1) {
        setHasEnded(true);
        return;
      }

      setSelectedChoice(null);
      setQuestionIndex((prev) => prev + 1);
    }, 1500);
  }, [selectedChoice, currentQuestion.correct, questionIndex]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (showResult || hasEnded) return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = event.key;
      if (["1", "2", "3", "4"].includes(key)) {
        const index = parseInt(key, 10) - 1;
        if (index >= 0 && index < currentQuestion.options.length) {
          setSelectedChoice(index);
        }
      } else if (key === "Enter") {
        handleNext();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [handleNext, currentQuestion.options.length, showResult, hasEnded]);

  const elapsed =
    isClient && now
      ? formatTimeDelta(differenceInSeconds(now, gameStartTime))
      : "0s";

  const progressPercent = Math.round(
    ((questionIndex + (showResult ? 1 : 0)) / SAMPLE_QUESTIONS.length) * 100,
  );

  if (hasEnded) {
    const scorePercent = Math.round(
      (stats.correct_answer / SAMPLE_QUESTIONS.length) * 100,
    );

    return (
      <section className="border-t border-gray-200 bg-white py-14">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-md">
            <div className="border-b border-gray-200 bg-gradient-to-r from-blue-50 to-green-50 px-6 py-6 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-green-200 bg-white text-green-600 shadow-sm">
                <Trophy className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="text-2xl font-bold text-gray-900">
                Quiz Complete!
              </h2>
              <p className="mt-1 text-sm text-gray-600">
                Biology: Photosynthesis · Sample Classroom Quiz
              </p>
            </div>

            <div className="p-6 text-center">
              <div className="mx-auto grid max-w-lg grid-cols-3 gap-3">
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3.5">
                  <p className="text-xs font-medium text-gray-500">Accuracy</p>
                  <p className="mt-1 text-xl font-bold text-blue-600">
                    {scorePercent}%
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3.5">
                  <p className="text-xs font-medium text-gray-500">Time</p>
                  <p className="mt-1 text-xl font-bold text-gray-900">
                    {elapsed}
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3.5">
                  <p className="text-xs font-medium text-gray-500">Result</p>
                  <p className="mt-1 text-xl font-bold">
                    <span className="text-green-600">
                      {stats.correct_answer}
                    </span>
                    <span className="mx-1 text-gray-300">/</span>
                    <span className="text-red-600">{stats.wrong_answer}</span>
                  </p>
                </div>
              </div>

              <Button
                onClick={() => window.location.reload()}
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "mt-6 min-h-11 rounded-lg bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700",
                )}
              >
                Try Again <BarChart className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="border-t border-gray-200 bg-white py-14">
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="mb-8 text-center">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-green-600">
            Interactive preview
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
            See Aiversety in Action
          </h2>
          <p className="mt-2.5 text-sm text-gray-600 sm:text-base">
            Try a sample quiz generated from a biology textbook chapter.
          </p>
        </div>

        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-md">
          {/* Quiz Header Strip matching Chat & Classrooms */}
          <div className="border-b border-gray-200 bg-gradient-to-r from-blue-50 to-green-50 px-5 py-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-semibold text-gray-800 shadow-sm">
                  Biology: Photosynthesis
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-white/80 px-2.5 py-1 text-xs font-medium text-gray-600">
                  <Timer className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                  {elapsed}
                </span>
              </div>

              {/* Compact Score Pill */}
              <div className="inline-flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-3 py-1.5 shadow-sm">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-green-600">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {stats.correct_answer}
                </span>
                <span className="h-4 w-px bg-gray-200" aria-hidden="true" />
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-600">
                  {stats.wrong_answer}
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
            </div>
          </div>

          {/* Slim Progress Bar */}
          <div className="h-1 w-full bg-gray-100">
            <div
              className="h-full bg-gradient-to-r from-blue-600 to-green-500 transition-all duration-300"
              style={{ width: `${Math.max(progressPercent, 10)}%` }}
            />
          </div>

          <div className="p-5 sm:p-6">
            {/* Question Box */}
            <div className="mb-5 flex items-start gap-3.5 rounded-xl border border-gray-200 bg-gray-50/80 p-4 sm:p-5">
              <div className="flex shrink-0 flex-col items-center rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-center shadow-sm">
                <span className="text-sm font-bold leading-tight text-blue-600">
                  {questionIndex + 1}
                </span>
                <span className="text-[10px] font-medium text-gray-400">
                  of {SAMPLE_QUESTIONS.length}
                </span>
              </div>
              <p className="text-sm font-semibold leading-6 text-gray-900 sm:text-base">
                {currentQuestion?.question}
              </p>
            </div>

            {/* Answer Options */}
            <div className="space-y-2.5">
              {currentQuestion.options.map((option, index) => {
                const isSelected = selectedChoice === index;
                const isCorrectOption = index === currentQuestion.correct;

                let stateClasses =
                  "border-gray-200 bg-white text-gray-800 hover:border-blue-400 hover:bg-blue-50/40";
                let badgeClasses =
                  "border-gray-200 bg-gray-100 text-gray-700";

                if (showResult) {
                  if (isCorrectOption) {
                    stateClasses =
                      "border-green-600 bg-green-600 text-white shadow-sm";
                    badgeClasses =
                      "border-green-500 bg-green-700 text-white";
                  } else if (isSelected && !isCorrectOption) {
                    stateClasses =
                      "border-red-600 bg-red-600 text-white shadow-sm";
                    badgeClasses = "border-red-500 bg-red-700 text-white";
                  } else {
                    stateClasses =
                      "border-gray-200 bg-gray-50 text-gray-400 opacity-75";
                  }
                } else if (isSelected) {
                  stateClasses =
                    "border-blue-600 bg-blue-50 text-blue-950 ring-2 ring-blue-600/15 shadow-sm";
                  badgeClasses = "border-blue-600 bg-blue-600 text-white";
                }

                return (
                  <button
                    key={index}
                    type="button"
                    onClick={() => !showResult && setSelectedChoice(index)}
                    disabled={showResult}
                    className={cn(
                      "flex min-h-14 w-full items-center gap-3.5 rounded-xl border px-3.5 py-3 text-left text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-default",
                      stateClasses,
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-xs font-semibold transition-colors",
                        badgeClasses,
                      )}
                    >
                      {index + 1}
                    </span>
                    <span className="flex-1 leading-snug">{option}</span>
                  </button>
                );
              })}
            </div>

            {/* Footer Actions + Keyboard Shortcut Hint */}
            <div className="mt-5 flex flex-col items-center justify-between gap-3 border-t border-gray-200 pt-4 sm:flex-row">
              <p className="hidden items-center gap-1.5 text-xs text-gray-500 sm:inline-flex">
                Press
                <kbd className="rounded border border-gray-300 bg-gray-100 px-1.5 py-0.5 font-mono text-[11px] text-gray-700">
                  1–4
                </kbd>
                to select ·
                <kbd className="rounded border border-gray-300 bg-gray-100 px-1.5 py-0.5 font-mono text-[11px] text-gray-700">
                  Enter
                </kbd>
                to continue
              </p>

              <Button
                variant="default"
                className={cn(
                  "min-h-10 w-full rounded-lg px-5 text-sm font-semibold sm:w-auto",
                  showResult
                    ? selectedChoice === currentQuestion.correct
                      ? "bg-green-600 text-white hover:bg-green-600"
                      : "bg-red-600 text-white hover:bg-red-600"
                    : "bg-blue-600 text-white hover:bg-blue-700",
                )}
                onClick={handleNext}
                disabled={selectedChoice === null || showResult}
              >
                {showResult ? (
                  selectedChoice === currentQuestion.correct ? (
                    "Correct!"
                  ) : (
                    "Incorrect!"
                  )
                ) : (
                  <span className="flex items-center">
                    Next <ChevronRight className="ml-1.5 h-4 w-4" />
                  </span>
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default SampleQuiz;
