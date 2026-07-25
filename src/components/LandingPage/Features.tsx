import {
  BarChart3,
  Bolt,
  ListChecks,
  ScanSearch,
  ShieldCheck,
  Smartphone,
} from "lucide-react";

const Features = () => {
  const features = [
    {
      icon: ListChecks,
      title: "Smart Question Generation",
      description:
        "AI analyzes your content and creates relevant, engaging questions that test comprehension and retention.",
    },
    {
      icon: Bolt,
      title: "Instant Results",
      description:
        "Generate complete quizzes in seconds from any URL or PDF document. No manual question writing required.",
    },
    {
      icon: BarChart3,
      title: "Progress Tracking",
      description:
        "Monitor your performance with detailed analytics and identify areas that need more attention.",
    },
    {
      icon: ScanSearch,
      title: "Topic Identification",
      description:
        "Find important topics from any content you upload, to figure out the areas of interest in your content.",
    },
    {
      icon: Smartphone,
      title: "Mobile Friendly",
      description:
        "Students can take quizzes on any device. Perfect for homework, classroom activities, or self-study.",
    },
    {
      icon: ShieldCheck,
      title: "Safe & Secure",
      description:
        "Your content and student data are protected with enterprise-grade security and privacy measures.",
    },
  ];

  return (
    <section className="border-t border-slate-200 bg-slate-100/70 py-12">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="mb-9 text-center">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-blue-600">
            Built for better learning
          </p>
          <h2 className="mb-3 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Why Teachers & Parents Love Aiversety
          </h2>
          <p className="mx-auto max-w-2xl text-base leading-7 text-slate-600">
            Powerful features designed to make learning more effective and
            assessment creation effortless
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature, index) => (
            <div
              key={index}
              className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md"
            >
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition-colors group-hover:bg-blue-600 group-hover:text-white">
                <feature.icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="mb-2 text-base font-semibold text-slate-900">
                {feature.title}
              </h3>
              <p className="text-sm leading-6 text-slate-600">
                {feature.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default Features;
