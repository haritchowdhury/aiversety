import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  FileText,
  MessageSquare,
  MessageSquareText,
  PlayCircle,
  Send,
  Sparkles,
  UploadCloud,
} from "lucide-react";

const HeroSection = () => {
  const previewTopics = [
    { name: "Chloroplasts", attempts: [1, 2] },
    { name: "Light Reactions", attempts: [1] },
    { name: "Calvin Cycle", attempts: [] },
  ];

  return (
    <section className="relative isolate overflow-hidden border-b border-gray-200 bg-gradient-to-br from-blue-50 via-white to-green-50 py-12 sm:py-16 lg:py-20">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-45"
        style={{
          backgroundImage:
            "radial-gradient(rgba(148, 163, 184, 0.35) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      />
      <div className="pointer-events-none absolute -left-24 top-8 -z-10 h-72 w-72 rounded-full bg-blue-200/30 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 bottom-0 -z-10 h-72 w-72 rounded-full bg-green-200/30 blur-3xl" />

      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left column: Value proposition & CTAs */}
          <div className="text-center lg:col-span-6 lg:text-left">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-blue-700 shadow-sm backdrop-blur">
              <span className="h-2 w-2 rounded-full bg-green-500" />
              AI-powered learning from any PDF or URL
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl lg:text-[2.75rem] lg:leading-[1.15]">
              Turn study materials into
              <span className="block bg-gradient-to-r from-blue-600 to-emerald-500 bg-clip-text text-transparent">
                interactive learning experiences
              </span>
            </h1>

            <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-gray-600 sm:text-lg lg:mx-0">
              Create AI-generated quizzes and chatbots from any URL or
              PDF—ideal for teachers, parents, and curious learners.
            </p>

            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start">
              <Link
                href="/sign-in"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition-all hover:-translate-y-0.5 hover:bg-blue-700 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
              >
                Get started free
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/demo"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-blue-600 bg-white px-6 py-2.5 text-sm font-semibold text-blue-600 shadow-sm transition-all hover:-translate-y-0.5 hover:bg-blue-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
              >
                <PlayCircle className="h-4 w-4" aria-hidden="true" />
                Watch the demo
              </Link>
            </div>

            <p className="mt-4 text-xs font-medium text-gray-500">
              No credit card required · Start with your own content
            </p>

            {/* Compact workflow strip matching the app flow */}
            <div className="mt-7 flex flex-wrap items-center justify-center gap-2 lg:justify-start">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white/90 px-3 py-1.5 text-xs font-medium text-gray-700 shadow-sm">
                <UploadCloud
                  className="h-3.5 w-3.5 text-blue-600"
                  aria-hidden="true"
                />
                PDF or URL
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white/90 px-3 py-1.5 text-xs font-medium text-gray-700 shadow-sm">
                <MessageSquareText
                  className="h-3.5 w-3.5 text-blue-600"
                  aria-hidden="true"
                />
                Document Chat
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white/90 px-3 py-1.5 text-xs font-medium text-gray-700 shadow-sm">
                <Sparkles
                  className="h-3.5 w-3.5 text-green-600"
                  aria-hidden="true"
                />
                Topics &amp; Quizzes
              </span>
            </div>
          </div>

          {/* Right column: Miniature preview mirroring the real Chat & Quiz sidebar */}
          <div className="lg:col-span-6">
            <div
              aria-label="Preview of an Aiversety classroom workspace"
              className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl shadow-blue-900/5"
            >
              {/* Mock top bar matching app Header */}
              <div className="flex items-center justify-between border-b border-gray-200 bg-white px-4 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-50 to-green-50 border border-blue-200 text-blue-600">
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                  <span className="truncate text-xs font-semibold text-gray-800">
                    Biology Ch. 4 — Photosynthesis
                  </span>
                </div>
                <span className="shrink-0 rounded-full border border-green-200 bg-green-50 px-2.5 py-0.5 text-[11px] font-semibold text-green-700">
                  Classroom
                </span>
              </div>

              {/* Split workbench mirroring LeftSideBar + Chat */}
              <div className="grid grid-cols-1 bg-gradient-to-br from-blue-50 to-green-50 sm:grid-cols-12">
                {/* Mini LeftSideBar + TopicQuizChips */}
                <div className="border-b border-gray-200 sm:col-span-5 sm:border-b-0 sm:border-r">
                  <div className="border-b border-gray-200 bg-white/60 px-3 py-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-gray-500">
                      <FileText className="h-3 w-3" aria-hidden="true" />
                      Classroom
                    </div>
                    <p className="mt-0.5 truncate text-xs font-semibold text-gray-800">
                      Photosynthesis.pdf
                    </p>
                  </div>

                  <div className="border-b border-gray-200 px-3 py-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-800">
                      <MessageSquare
                        className="h-3.5 w-3.5 text-gray-500"
                        aria-hidden="true"
                      />
                      Quiz Options
                    </div>
                  </div>

                  <div className="space-y-2.5 p-3">
                    <p className="text-[11px] font-medium text-gray-500">
                      Suggested Topics:
                    </p>
                    <div className="space-y-2">
                      {previewTopics.map((topic) => (
                        <div
                          key={topic.name}
                          className="flex flex-wrap items-center gap-1.5"
                        >
                          <span className="inline-flex items-center rounded-md border border-gray-300 bg-gray-200/90 px-2 py-0.5 text-[11px] font-medium text-gray-800">
                            {topic.name}
                          </span>
                          {topic.attempts.map((attempt) => (
                            <span
                              key={attempt}
                              className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-gray-400 bg-white px-1 text-[10px] font-semibold text-gray-700"
                            >
                              {attempt}
                            </span>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Mini Chat Pane */}
                <div className="flex flex-col justify-between p-3.5 sm:col-span-7">
                  <div className="space-y-3">
                    <div className="ml-auto max-w-[88%] rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white shadow-sm">
                      How do light reactions produce ATP?
                    </div>

                    <div className="mr-auto max-w-[94%] rounded-lg bg-gray-600 px-3 py-2.5 text-xs leading-relaxed text-gray-100 shadow-sm">
                      <p className="font-medium">
                        Chlorophyll absorbs sunlight in the thylakoid membrane,
                        exciting electrons through the transport chain to drive
                        ATP synthase.
                      </p>
                      <div className="mt-2 border-t border-gray-500 pt-1.5 text-[10px] text-gray-200">
                        <span className="font-semibold">Sources:</span>{" "}
                        Photosynthesis.pdf · Section 4.2
                      </div>
                    </div>
                  </div>

                  {/* Mini Composer Bar */}
                  <div className="mt-4 flex items-center gap-2 border-t border-gray-200 pt-3">
                    <div className="flex-1 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-400">
                      Ask something...
                    </div>
                    <div
                      aria-hidden="true"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-blue-600 text-white"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default HeroSection;
