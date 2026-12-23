import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    // The chart engine ships as a prebuilt tarball packed from the Dcom-Tech/lightweight-charts fork.
    optimizePackageImports: ["lucide-react"],
  },
};

export default nextConfig;
