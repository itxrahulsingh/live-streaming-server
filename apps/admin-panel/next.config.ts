// Copyright (c) 2026 Kliff Technologies. Created by Rahul Singh (@itxrahulsingh).
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Turbopack is used automatically for `next dev --turbopack`.
  // Production builds use webpack unless --turbopack is passed to next build.
};

export default nextConfig;
