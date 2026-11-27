import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdfkit", "pdfjs-dist", "dejavu-fonts-ttf"],
  outputFileTracingIncludes: {
    "/api/uploads/[id]/documents/[docId]/download": [
      "./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans*.ttf",
      "./node_modules/pdfkit/js/standard-fonts/**",
    ],
  },
  eslint: {
    // Warning: This allows production builds to successfully complete even if
    // your project has ESLint errors.
    ignoreDuringBuilds: true,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
    ],
  },
};

export default nextConfig;
