import type { NextConfig } from "next";
import { resolveBuildId } from "./src/lib/errors/build-id";

const deploymentId = resolveBuildId(process.env);

const nextConfig: NextConfig = {
  ...(deploymentId ? { deploymentId } : {}),
  env: {
    NEXT_PUBLIC_XIAV_BUILD_ID: deploymentId,
  },
};

export default nextConfig;
