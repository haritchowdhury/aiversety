"use client";
import { useState, useRef } from "react";
import { ArrowRight, FileText, Link2, UploadCloud } from "lucide-react";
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
    <section className="bg-white py-12">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <div className="mb-7 text-center">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-blue-600">
            Try it with your content
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Create your learning space
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-600 sm:text-base">
            Add a public web page or PDF and Aiversety will prepare the next
            step for you.
          </p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-200/60">
          <div className="p-5 sm:p-6">
            {/* Show message for unauthenticated users */}
            <div className="mb-5 flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50/80 p-3.5">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
                <FileText className="h-4 w-4" aria-hidden="true" />
              </div>
              <p className="text-sm leading-6 text-blue-900">
                Start below. You&apos;ll be asked to sign in before your content
                is processed.
              </p>
            </div>

            {/* Tab Navigation */}
            <div
              className="mb-6 flex rounded-xl bg-slate-100 p-1"
              role="tablist"
              aria-label="Content source"
            >
              <button
                onClick={() => setActiveTab("url")}
                role="tab"
                aria-selected={activeTab === "url"}
                className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  activeTab === "url"
                    ? "bg-white text-blue-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Link2 className="h-4 w-4" aria-hidden="true" />
                From URL
              </button>
              <button
                onClick={() => setActiveTab("pdf")}
                role="tab"
                aria-selected={activeTab === "pdf"}
                className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  activeTab === "pdf"
                    ? "bg-white text-blue-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <UploadCloud className="h-4 w-4" aria-hidden="true" />
                Upload PDF
              </button>
            </div>

            {/* URL Input */}
            {activeTab === "url" && (
              <div className="space-y-5" role="tabpanel">
                <div>
                  <label
                    htmlFor="landing-url"
                    className="mb-2 block text-sm font-medium text-slate-700"
                  >
                    Paste any URL (article, blog post, Wikipedia page, etc.)
                  </label>
                  <input
                    id="landing-url"
                    type="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://example.com/article"
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    onClick={handleUrlSubmit}
                    disabled={!url || isLoading}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-emerald-600/20 transition-all hover:-translate-y-0.5 hover:bg-emerald-700 disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
                  >
                    {isLoading && <InlineSpinner />}
                    {isLoading ? "Processing..." : "Continue"}
                    {!isLoading && (
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* PDF Upload */}
            {activeTab === "pdf" && (
              <div className="space-y-5" role="tabpanel">
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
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
                    className="cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center transition-all hover:border-blue-400 hover:bg-blue-50/50"
                    aria-busy={isLoading || undefined}
                  >
                    <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-white text-blue-600 shadow-sm">
                      <UploadCloud className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="mb-1 text-sm font-medium text-slate-700">
                      Choose a PDF to continue
                    </p>
                    <button
                      className="inline-flex min-h-11 items-center justify-center gap-2 px-3 text-sm font-semibold text-blue-600 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      disabled={isLoading}
                      type="button"
                    >
                      {isLoading && <InlineSpinner />}
                      {isLoading ? "Preparing file..." : "browse files"}
                    </button>
                    <p className="mt-1 text-xs text-slate-500">
                      Maximum file size: 10MB
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Progress Indicator */}
            {isLoading && (
              <div className="mt-5 rounded-xl bg-blue-50 p-4">
                <div className="flex items-center justify-center gap-3">
                  <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-200 border-b-blue-600" />
                  <span className="text-sm font-medium text-blue-700">
                    Processing your content...
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

export default ContentInput;
