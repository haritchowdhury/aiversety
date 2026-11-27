import HeroSection from "@/components/LandingPage/HeroSection";
import ContentInput from "@/components/LandingPage/ContentInput";
import SampleQuiz from "@/components/LandingPage/SampleQuiz";
import Features from "@/components/LandingPage/Features";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "lucide-react";

const Landing = () => {
  return (
    <main className="min-h-screen overflow-hidden bg-white pt-16 text-gray-900">
      <HeroSection />
      <ContentInput />
      <SampleQuiz />
      <Features />

      {/* Closing CTA strip matching Chat & Classrooms palette */}
      <section className="border-t border-gray-200 bg-gradient-to-br from-blue-50 via-white to-green-50 py-12">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <div className="flex flex-col items-center justify-between gap-6 rounded-xl border border-gray-200 bg-white p-6 text-center shadow-md sm:flex-row sm:p-8 sm:text-left">
            <div className="max-w-lg">
              <h2 className="text-xl font-bold text-gray-900 sm:text-2xl">
                Ready to build your first classroom?
              </h2>
              <p className="mt-1.5 text-sm leading-6 text-gray-600">
                Upload a PDF or paste any article URL to chat with your material
                and generate quizzes in seconds.
              </p>
            </div>
            <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row">
              <Link
                href="/sign-in"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
              >
                Get started free
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/demo"
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-blue-600 bg-white px-5 py-2.5 text-sm font-semibold text-blue-600 transition-colors hover:bg-blue-700 hover:text-white"
              >
                Watch demo
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-gray-200 bg-white py-8 text-gray-600">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col items-center justify-between gap-6 sm:flex-row">
            <div className="max-w-md text-center sm:text-left">
              <Link href="/" aria-label="Aiversety home">
                <div className="mb-2 inline-flex items-center font-bold text-gray-900">
                  <Image
                    src="/image__1_-removebg-preview.png"
                    alt="Aiversety Logo"
                    width={128}
                    height={128}
                    className="h-14 w-14 object-contain"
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
                className="rounded-lg px-3.5 py-2 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-100 hover:text-blue-600"
              >
                Sign in
              </Link>
              <Link
                href="/demo"
                className="rounded-lg border border-blue-600 px-3.5 py-2 text-sm font-semibold text-blue-600 transition-colors hover:bg-blue-700 hover:text-white"
              >
                Watch demo
              </Link>
            </div>
          </div>
          <div className="mt-6 border-t border-gray-200 pt-5 text-center text-xs text-gray-500">
            <p>&copy; {new Date().getFullYear()} Aiversety. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </main>
  );
};

export default Landing;
