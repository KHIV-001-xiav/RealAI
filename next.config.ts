import type { NextConfig } from "next";
import { resolveBuildId } from "./src/lib/errors/build-id";

const deploymentId = resolveBuildId(process.env);

const nextConfig: NextConfig = {
  ...(deploymentId ? { deploymentId } : {}),
  experimental: {
    serverActions: {
      // Leave headroom for multipart metadata under Vercel's 4.5 MB request limit.
      bodySizeLimit: "4.3mb",
    },
  },
  env: {
    NEXT_PUBLIC_XIAV_BUILD_ID: deploymentId,
  },
};

export default nextConfig;
