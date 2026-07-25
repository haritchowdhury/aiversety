"use client";
import { useEffect, useState, useMemo, useCallback } from "react";
import { differenceInSeconds } from "date-fns";
import { BarChart, ChevronRight, Timer } from "lucide-react";
import { cn, formatTimeDelta } from "@/lib/utils";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import MCQCounter from "@/components/Quiz/MCQCounter";

interface SampleQuestion {
  id: string;
  question: string;
  options: string[];
  correct: number;
}

const SampleQuiz = () => {
  const sampleQuestions: SampleQuestion[] = [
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
    () => sampleQuestions[questionIndex],
    [questionIndex, sampleQuestions],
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

      if (questionIndex >= sampleQuestions.length - 1) {
        setHasEnded(true);
        return;
      }

      setSelectedChoice(null);
      setQuestionIndex((prev) => prev + 1);
    }, 1500);
  }, [
    selectedChoice,
    currentQuestion.correct,
    questionIndex,
    sampleQuestions.length,
  ]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (showResult) return; // Disable keyboard input when showing result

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
  }, [handleNext, currentQuestion.options.length, showResult]);

  if (hasEnded) {
    return (
      <section className="border-t border-slate-100 bg-white py-12">
        <div className="mx-auto max-w-3xl px-4 text-center sm:px-6">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 shadow-sm sm:p-8">
            <h2 className="mb-3 text-2xl font-bold text-slate-950">
              Quiz Complete!
            </h2>
            <div className="mt-3 inline-block rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white">
              You completed the demo in{" "}
              {isClient && now
                ? formatTimeDelta(differenceInSeconds(now, gameStartTime))
                : "0s"}
            </div>
            <div className="mt-5 space-y-1.5">
              <div className="text-base">
                <span className="font-semibold text-emerald-600">
                  Correct: {stats.correct_answer}
                </span>{" "}
                |{" "}
                <span className="font-semibold text-red-600">
                  Wrong: {stats.wrong_answer}
                </span>
              </div>
              <div className="text-sm text-slate-600">
                Score:{" "}
                {Math.round(
                  (stats.correct_answer / sampleQuestions.length) * 100,
                )}
                %
              </div>
            </div>
            <Button
              onClick={() => window.location.reload()}
              className={cn(
                buttonVariants({ size: "lg" }),
                "mt-5 min-h-11 rounded-xl bg-blue-600 text-sm hover:bg-blue-700",
              )}
            >
              Try Again <BarChart className="w-4 h-4 ml-2" />
            </Button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="border-t border-slate-100 bg-white py-12">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <div className="mb-8 text-center">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-emerald-600">
            Interactive preview
          </p>
          <h2 className="mb-3 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            See aiversety in Action
          </h2>
          <p className="text-base text-slate-600">
            Here&apos;s a sample quiz generated from a biology textbook chapter.
          </p>
        </div>

        <div className="mx-auto w-full rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-lg shadow-slate-200/50 sm:p-6">
          <div className="mb-5 flex flex-row justify-between gap-4">
            <div className="flex flex-col">
              <p className="text-sm">
                <span className="text-slate-500">Topic</span> &nbsp;
                <span className="rounded-lg bg-slate-800 px-2 py-1 text-xs font-medium text-white">
                  Biology: Photosynthesis
                </span>
              </p>
              <div className="mt-2.5 flex self-start text-sm text-slate-500">
                <Timer className="mr-1.5 h-4 w-4" />
                {isClient && now
                  ? formatTimeDelta(differenceInSeconds(now, gameStartTime))
                  : "0s"}
              </div>
            </div>
            <MCQCounter
              correct_answers={stats.correct_answer}
              wrong_answers={stats.wrong_answer}
            />
          </div>

          <Card className="mb-4 w-full border-slate-200 bg-white shadow-sm">
            <CardHeader className="flex flex-row items-center p-4">
              <CardTitle className="mr-4 divide-y divide-slate-300 text-center text-base">
                <div>{questionIndex + 1}</div>
                <div className="text-xs text-slate-500">
                  {sampleQuestions.length}
                </div>
              </CardTitle>
              <CardDescription className="flex-grow text-sm font-medium leading-6 text-slate-700 sm:text-base">
                {currentQuestion?.question}
              </CardDescription>
            </CardHeader>
          </Card>

          <div className="flex flex-col items-center justify-center w-full">
            {currentQuestion.options.map((option, index) => {
              let buttonVariant: "default" | "outline" | "destructive" =
                "outline";
              let buttonClass = "";

              if (showResult) {
                if (index === currentQuestion.correct) {
                  buttonVariant = "default";
                  buttonClass = "bg-green-500 hover:bg-green-600 text-white";
                } else if (
                  index === selectedChoice &&
                  index !== currentQuestion.correct
                ) {
                  buttonVariant = "destructive";
                }
              } else if (selectedChoice === index) {
                buttonVariant = "default";
              }

              return (
                <Button
                  key={index}
                  variant={buttonVariant}
                  className={cn(
                    "mb-3 min-h-14 w-full justify-start rounded-xl px-3 py-3 text-sm transition-all duration-300",
                    buttonClass,
                  )}
                  onClick={() => !showResult && setSelectedChoice(index)}
                  disabled={showResult}
                >
                  <div className="flex items-center justify-start">
                    <div className="mr-3 rounded-lg border bg-slate-800 px-2.5 py-1.5 text-xs text-white">
                      {index + 1}
                    </div>
                    <div className="text-start">{option}</div>
                  </div>
                </Button>
              );
            })}

            <Button
              variant="default"
              className="mt-1 min-h-11 rounded-xl bg-blue-600 text-sm hover:bg-blue-700"
              size="lg"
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
                <div className="font-semibold flex items-center">
                  Next <ChevronRight className="w-4 h-4 ml-2" />
                </div>
              )}
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default SampleQuiz;
