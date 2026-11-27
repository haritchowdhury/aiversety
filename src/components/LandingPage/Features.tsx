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
      accent: "blue" as const,
      title: "Smart Question Generation",
      description:
        "AI analyzes your content and creates relevant, engaging questions that test comprehension and retention.",
    },
    {
      icon: Bolt,
      accent: "green" as const,
      title: "Instant Results",
      description:
        "Generate complete quizzes in seconds from any URL or PDF document. No manual question writing required.",
    },
    {
      icon: BarChart3,
      accent: "blue" as const,
      title: "Progress Tracking",
      description:
        "Monitor your performance with detailed analytics and identify areas that need more attention.",
    },
    {
      icon: ScanSearch,
      accent: "green" as const,
      title: "Topic Identification",
      description:
        "Find important topics from any content you upload, to figure out the areas of interest in your content.",
    },
    {
      icon: Smartphone,
      accent: "blue" as const,
      title: "Mobile Friendly",
      description:
        "Students can take quizzes on any device. Perfect for homework, classroom activities, or self-study.",
    },
    {
      icon: ShieldCheck,
      accent: "green" as const,
      title: "Safe & Secure",
      description:
        "Your content and student data are protected with enterprise-grade security and privacy measures.",
    },
  ];

  return (
    <section className="border-t border-gray-200 bg-gradient-to-b from-gray-50 to-white py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-10 text-center">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-blue-600">
            Built for better learning
          </p>
          <h2 className="mb-3 text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
            Why Teachers &amp; Parents Love Aiversety
          </h2>
          <p className="mx-auto max-w-2xl text-sm leading-6 text-gray-600 sm:text-base">
            Powerful features designed to make learning more effective and
            assessment creation effortless
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature, index) => {
            const isGreen = feature.accent === "green";
            return (
              <div
                key={index}
                className="group rounded-xl border border-gray-200 bg-white p-6 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
              >
                <div
                  className={`mb-4 flex h-11 w-11 items-center justify-center rounded-lg border transition-colors ${
                    isGreen
                      ? "border-green-200 bg-green-50 text-green-600 group-hover:bg-green-600 group-hover:text-white"
                      : "border-blue-200 bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white"
                  }`}
                >
                  <feature.icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mb-2 text-base font-semibold text-gray-900">
                  {feature.title}
                </h3>
                <p className="text-sm leading-6 text-gray-600">
                  {feature.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default Features;
