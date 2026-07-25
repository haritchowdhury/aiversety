import Link from "next/link";

const HeroSection = () => {
  return (
    <section className="relative isolate overflow-hidden border-b border-blue-100 bg-gradient-to-br from-blue-50 via-white to-emerald-50 py-12 sm:py-16">
      <div className="absolute -left-24 top-10 -z-10 h-64 w-64 rounded-full bg-blue-200/30 blur-3xl" />
      <div className="absolute -right-24 bottom-0 -z-10 h-64 w-64 rounded-full bg-emerald-200/30 blur-3xl" />

      <div className="mx-auto max-w-5xl px-4 text-center sm:px-6">
        <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white/80 px-3 py-1.5 text-xs font-semibold text-blue-700 shadow-sm backdrop-blur">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          AI-powered learning from any PDF or URL
        </div>
        <h1 className="mx-auto max-w-4xl text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl lg:text-[2.75rem] lg:leading-tight">
          Turn study materials into
          <span className="block bg-gradient-to-r from-blue-600 to-emerald-500 bg-clip-text text-transparent">
            interactive learning experiences
          </span>
        </h1>
        <p className="mx-auto mb-7 mt-5 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">
          Create AI-generated quizzes and chatbots from any URL or PDF—ideal for
          teachers, parents, and curious learners.
        </p>
        <div className="flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            href="/sign-in"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition-all hover:-translate-y-0.5 hover:bg-blue-700 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            Get started free
          </Link>
          <Link
            href="/demo"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white/80 px-6 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition-all hover:-translate-y-0.5 hover:border-blue-300 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            Watch the demo
          </Link>
        </div>
        <p className="mt-5 text-xs font-medium text-slate-500">
          No credit card required · Start with your own content
        </p>
      </div>
    </section>
  );
};

export default HeroSection;
