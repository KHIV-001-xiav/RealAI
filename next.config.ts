import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "DENY" },
        // XiAV's own origin needs microphone access for its voice assistant.
        // Keep camera and location denied; do not block microphone on this origin.
        { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" }
      ]
    }];
  }
};

export default nextConfig;
