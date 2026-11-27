"use client";
import { useState, useRef } from "react";
import {
  ArrowRight,
  BookOpen,
  Link2,
  Lock,
  MessageSquareText,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { InlineSpinner } from "@/components/loading/LoadingPrimitives";

const ContentInput = () => {
  const [activeTab, setActiveTab] = useState<"url" | "pdf">("url");
  const [url, setUrl] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const { toast } = useToast();

  const handleUrlSubmit = async () => {
    if (!url.trim()) return;
    setIsLoading(true);

    // Store URL in sessionStorage and redirect to sign-in with callback
    sessionStorage.setItem("pendingUrl", url.trim());
    sessionStorage.setItem("pendingType", "url");

    // Redirect to sign-in with callbackUrl pointing to the processing page
    router.push(
      `/sign-in?callbackUrl=${encodeURIComponent("/process-content")}`,
    );
  };

  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setIsLoading(true);

    // Convert file to base64 and store in sessionStorage for unauthenticated users
    const reader = new FileReader();
    reader.onload = (e) => {
      const base64String = e.target?.result as string;
      sessionStorage.setItem("pendingFile", base64String);
      sessionStorage.setItem("pendingFileName", file.name);
      sessionStorage.setItem("pendingType", "pdf");

      // Redirect to sign-in with callbackUrl pointing to the processing page
      router.push(
        `/sign-in?callbackUrl=${encodeURIComponent("/process-content")}`,
      );
    };
    reader.onerror = () => {
      setIsLoading(false);
      toast({
        description: "Could not read this PDF. Please try again.",
        duration: 2000,
        variant: "destructive",
      });
    };
    reader.readAsDataURL(file);
  };

  return (
    <section className="bg-gradient-to-b from-gray-50 to-white py-14">
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="mb-8 text-center">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-blue-600">
            Try it with your content
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
            Create your learning space
          </h2>
          <p className="mx-auto mt-2.5 max-w-xl text-sm leading-6 text-gray-600 sm:text-base">
            Add a public web page or PDF and Aiversety will build a classroom
            ready for chat, topics, and quizzes.
          </p>
        </div>

        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-md">
          {/* Card Header Strip matching Chat & Classrooms */}
          <div className="flex flex-col gap-4 border-b border-gray-200 bg-gradient-to-r from-blue-50 to-green-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-white text-blue-600 shadow-sm">
                <BookOpen className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-gray-900">
                  Start a new Classroom
                </h3>
                <p className="text-xs text-gray-600">
                  Choose a web link or PDF document
                </p>
              </div>
            </div>

            {/* Tab Navigation matching RoomsDisplay toggle */}
            <div
              className="flex rounded-lg border border-gray-200 bg-white p-1 shadow-sm"
              role="tablist"
              aria-label="Content source"
            >
              <button
                type="button"
                onClick={() => setActiveTab("url")}
                role="tab"
                aria-selected={activeTab === "url"}
                className={`flex min-h-9 flex-1 items-center justify-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 sm:flex-initial ${
                  activeTab === "url"
                    ? "bg-blue-600 text-white shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <Link2 className="h-4 w-4" aria-hidden="true" />
                From URL
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("pdf")}
                role="tab"
                aria-selected={activeTab === "pdf"}
                className={`flex min-h-9 flex-1 items-center justify-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 sm:flex-initial ${
                  activeTab === "pdf"
                    ? "bg-blue-600 text-white shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <UploadCloud className="h-4 w-4" aria-hidden="true" />
                Upload PDF
              </button>
            </div>
          </div>

          <div className="p-5 sm:p-6">
            {/* URL Input */}
            {activeTab === "url" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleUrlSubmit();
                }}
                className="space-y-4"
                role="tabpanel"
              >
                <div>
                  <label
                    htmlFor="landing-url"
                    className="mb-2 block text-sm font-medium text-gray-700"
                  >
                    Paste any URL (article, blog post, Wikipedia page, etc.)
                  </label>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <div className="relative flex-1">
                      <Link2
                        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                        aria-hidden="true"
                      />
                      <input
                        id="landing-url"
                        type="url"
                        value={url}
                        onChange={(e) => setUrl(e.target.value)}
                        placeholder="https://example.com/article"
                        className="min-h-11 w-full rounded-lg border border-gray-300 bg-white pl-10 pr-4 py-2.5 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!url || isLoading}
                      className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-green-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-green-700 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-2"
                    >
                      {isLoading && <InlineSpinner />}
                      {isLoading ? "Processing..." : "Continue"}
                      {!isLoading && (
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* PDF Upload */}
            {activeTab === "pdf" && (
              <div className="space-y-4" role="tabpanel">
                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700">
                    Upload a PDF document
                  </label>
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileUpload}
                    accept="application/pdf"
                    className="hidden"
                  />
                  <div
                    onClick={() => {
                      if (!isLoading) fileInputRef.current?.click();
                    }}
                    className="group cursor-pointer rounded-xl border-2 border-dashed border-gray-300 bg-gradient-to-br from-blue-50/40 via-white to-green-50/40 p-7 text-center transition-all hover:border-blue-500 hover:bg-blue-50/40"
                    aria-busy={isLoading || undefined}
                  >
                    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-blue-200 bg-white text-blue-600 shadow-sm transition-transform group-hover:-translate-y-0.5">
                      <UploadCloud className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <p className="text-sm font-semibold text-gray-800">
                      Choose a PDF to continue
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                      Text-based PDF · Maximum file size: 10MB
                    </p>
                    <button
                      className="mt-4 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                      disabled={isLoading}
                      type="button"
                    >
                      {isLoading && <InlineSpinner />}
                      {isLoading ? "Preparing file..." : "Browse PDF"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Progress Indicator */}
            {isLoading && (
              <div className="mt-5 rounded-lg border border-blue-200 bg-blue-50 p-3.5">
                <div className="flex items-center justify-center gap-3">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-200 border-b-blue-600" />
                  <span className="text-sm font-medium text-blue-700">
                    Processing your content...
                  </span>
                </div>
              </div>
            )}

            {/* Subtle footer strip replacing bulky alert banner */}
            <div className="mt-5 flex flex-col gap-3 border-t border-gray-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-2 text-xs text-gray-500">
                <Lock className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                Start above — you&apos;ll sign in before your content is
                processed.
              </p>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-gray-600">
                <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-2 py-1">
                  <MessageSquareText className="h-3 w-3 text-blue-600" aria-hidden="true" />
                  AI Chat
                </span>
                <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-2 py-1">
                  <Sparkles className="h-3 w-3 text-green-600" aria-hidden="true" />
                  Topics &amp; Quiz
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default ContentInput;
