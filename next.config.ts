import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The R3F canvas is client-only anyway; disabling StrictMode's double-mount
  // keeps WebGL scenes/camera transitions predictable in development.
  reactStrictMode: false,
  images: { unoptimized: true },
  // Make committed walkthrough specs available to server routes when they are
  // read at request time (data/listings/<slug>.json).
  outputFileTracingIncludes: {
    "/**/*": ["./data/listings/**/*"],
  },
};

export default nextConfig;
