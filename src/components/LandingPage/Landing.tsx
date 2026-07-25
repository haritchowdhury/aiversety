//import Header from "@/components/Header";
import HeroSection from "@/components/LandingPage/HeroSection";
import ContentInput from "@/components/LandingPage/ContentInput";
import SampleQuiz from "@/components/LandingPage/SampleQuiz";
import Features from "@/components/LandingPage/Features";
import Link from "next/link";
import Image from "next/image";

const Landing = () => {
  return (
    <main className="min-h-screen overflow-hidden bg-slate-50 pt-16 text-slate-950">
      <HeroSection />
      <ContentInput />
      <SampleQuiz />
      <Features />

      <footer className="border-t border-slate-200 bg-white py-8 text-slate-600">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="flex flex-col items-center justify-between gap-6 sm:flex-row">
            <div className="max-w-md text-center sm:text-left">
              <Link href="/" aria-label="Aiversety home">
                <div className="mb-2 inline-flex items-center font-bold text-slate-900">
                  <Image
                    src="/image__1_-removebg-preview.png"
                    alt="Aiversety Logo"
                    width={128}
                    height={128}
                    className="h-16 w-16 object-contain"
                  />
                </div>
              </Link>
              <p className="text-sm leading-6">
                Transforming content into engaging activities for better
                learning outcomes.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Link
                href="/sign-in"
                className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-blue-700"
              >
                Sign in
              </Link>
              <Link
                href="/demo"
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
              >
                Watch demo
              </Link>
            </div>
          </div>
          <div className="mt-6 border-t border-slate-200 pt-5 text-center text-xs text-slate-500">
            <p>&copy; 2025 Aiversety. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </main>
  );
};

export default Landing;
