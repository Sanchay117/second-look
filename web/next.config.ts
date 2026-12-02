import type { NextConfig } from "next";

const config: NextConfig = {
  // The shared chain package ships TypeScript source.
  transpilePackages: ["@aevum-kit/aevum"],
  poweredByHeader: false,
};

export default config;
